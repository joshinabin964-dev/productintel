import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';
import { scrapePage, searchWeb } from '../../../lib/enrich';

const ENGINE_VERSION = 'v4-oss';
const AFTER_MAX = 140; // hard cap: a fix is a sentence, not a page

const THEME_KEYWORDS: Record<string, string[]> = {
  'CTA': ['button', 'cta', 'call to action', 'click', 'link', 'action', 'subscribe'],
  'Trust': ['trust', 'badge', 'testimonial', 'review', 'security', 'certification', 'logo', 'guarantee'],
  'Speed': ['speed', 'load', 'performance', 'lcp', 'slow', 'optimize', 'image size', 'render'],
  'Pricing': ['price', 'cost', 'expensive', 'plan', 'subscription', 'fee', 'billing'],
  'Mobile': ['mobile', 'responsive', 'phone', 'tablet', 'viewport', 'tap target'],
  'Checkout': ['checkout', 'cart', 'payment', 'buy', 'purchase', 'form', 'shipping'],
  'SEO': ['seo', 'meta', 'title', 'description', 'h1', 'heading', 'keyword', 'alt text'],
  'Content': ['content', 'copy', 'text', 'read', 'blog', 'article', 'typo']
};

function findTheme(text: string): string {
  if (!text) return 'General';
  const lower = text.toLowerCase();
  for (const [theme, keywords] of Object.entries(THEME_KEYWORDS)) {
    if (keywords.some(k => lower.includes(k))) return theme;
  }
  return 'General';
}

// 🔥 EXTRACT REAL FACTS from the live scrape — feed the model facts, not a blob.
function extractFacts(scrape: string, web: string) {
  const title = (scrape.match(/^Title:\s*(.+)$/m) || [])[1]?.trim() || '';
  const h1 = (scrape.match(/^#\s+(.+)$/m) || [])[1]?.trim() || ''; // single # = H1
  const hasH1 = !!h1 && h1 !== title; // if only the title has #, body H1 is missing
  // candidate button/CTA labels = short markdown link texts
  const linkTexts = [...scrape.matchAll(/\[([^\]]{2,30})\]\([^)]+\)/g)]
    .map(m => m[1].trim())
    .filter(t => t.split(/\s+/).length <= 4 && t.length <= 24);
  const ctaCandidates = [...new Set(linkTexts)].slice(0, 6);
  const trust = /testimonial|trusted by|logo|badge|review|\d stars|ssl|gdpr|soc ?2|pci|guarantee|verified/i.test(scrape + web);
  const price = (scrape.match(/\$\d[\d.,]*|free|\/month|per month|\/year/i) || [])[0] || '';
  return { title, h1, hasH1, ctaCandidates, trust, price };
}

function stripLeak(s: string): string {
  return (s || '').replace(/^(ACTION|BEFORE|AFTER)\s*:\s*/i, '').replace(/```/g, '').trim();
}

// 🔥 CAP: if the model still rambles, cut at a sentence boundary — never a mid-word dump
function capSentence(s: string, max = AFTER_MAX): string {
  const t = stripLeak(s);
  if (!t) return '';
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const last = Math.max(cut.lastIndexOf('.'), cut.lastIndexOf('!'), cut.lastIndexOf('?'));
  return last > 40 ? cut.slice(0, last + 1) : cut.replace(/\s+\S*$/, '') + '…';
}

function parseJsonFix(content: string) {
  try {
    const t = (content || '').replace(/```json/gi, '').replace(/```/g, '').trim();
    const j = JSON.parse(t);
    return { action: j.action || '', before: j.before || '', after: j.after || '' };
  } catch { return { action: '', before: '', after: '' }; }
}

async function callGroq(prompt: string) {
  const models = ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'];
  for (const model of models) {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.3,
          max_tokens: 600,
          response_format: { type: 'json_object' },
        }),
      });
      const data = await res.json();
      if (data.error) { console.error('Groq error', model, data.error); continue; }
      const c = data?.choices?.[0]?.message?.content;
      if (!c) continue;
      return parseJsonFix(c);
    } catch (e) { console.error('Groq fetch error', model, e); continue; }
  }
  return { action: '', before: '', after: '' };
}

export async function GET(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { data } = await supabaseAdmin.from('growth_plans').select('plan_data').eq('user_id', userId).order('created_at', { ascending: false }).limit(1).single();
  return NextResponse.json(data?.plan_data || null);
}

export async function POST(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: audit } = await supabaseAdmin.from('website_audits').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(1).single();
  const { data: sim } = await supabaseAdmin.from('simulations').select('*').eq('user_id', userId).eq('status', 'completed').order('created_at', { ascending: false }).limit(1).single();
  const { data: spy } = await supabaseAdmin.from('competitor_analyses').select('*').eq('user_id', userId).eq('status', 'completed').order('created_at', { ascending: false }).limit(1).single();
  const { data: review } = await supabaseAdmin.from('competitor_analyses').select('*').eq('user_id', userId).not('review_analysis', 'is', null).order('created_at', { ascending: false }).limit(1).single();

  const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url').eq('user_id', userId).single();
  const productUrl = onboarding?.product_url || '';
  const brand = productUrl.replace(/^https?:\/\//, '').split('/')[0] || 'this product';

  // 🔥 LIVE FETCH — current page + current web facts
  let scrape = '', web = '', liveOk = false, facts = null as ReturnType<typeof extractFacts> | null;
  if (productUrl) {
    [scrape, web] = await Promise.all([
      scrapePage(productUrl).catch(() => ''),
      searchWeb(`${brand} official site pricing features reviews`, 4).catch(() => ''),
    ]);
    scrape = (scrape || '').substring(0, 4000);
    web = (web || '').substring(0, 1200);
    facts = extractFacts(scrape, web);
    liveOk = scrape.length > 80 || web.length > 80;
    console.log('growth-engine live:', { liveOk, title: facts?.title, hasH1: facts?.hasH1, cta: facts?.ctaCandidates, trust: facts?.trust, price: facts?.price });
  }

  // findings used ONLY to rank which themes matter
  const findings: { theme: string; source: string; quote: string; severity: number }[] = [];
  if (audit?.audit_data?.findings) audit.audit_data.findings.forEach((f: any) => findings.push({ theme: findTheme(f.category + ' ' + f.finding), source: 'Audit', quote: f.finding, severity: f.risk === 'Critical' ? 3 : f.risk === 'High' ? 2 : 1 }));
  if (sim?.segment_results) sim.segment_results.filter((s: any) => s.hostile).forEach((s: any) => findings.push({ theme: findTheme(s.objection), source: 'Simulator', quote: `${s.tribe}: ${s.objection}`, severity: 3 }));
  if (spy?.analysis?.fatal_flaws) spy.analysis.fatal_flaws.forEach((f: string) => findings.push({ theme: findTheme(f), source: 'Spy', quote: f, severity: 2 }));
  if (review?.review_analysis?.what_users_hate) review.review_analysis.what_users_hate.forEach((h: any) => findings.push({ theme: findTheme(typeof h === 'string' ? h : h.text), source: 'Reviews', quote: typeof h === 'string' ? h : h.text, severity: 2 }));

  const themeScores: Record<string, { sources: Set<string>; quotes: string[]; maxSeverity: number }> = {};
  findings.forEach(f => {
    if (!themeScores[f.theme]) themeScores[f.theme] = { sources: new Set(), quotes: [], maxSeverity: 0 };
    themeScores[f.theme].sources.add(f.source); themeScores[f.theme].quotes.push(f.quote);
    if (f.severity > themeScores[f.theme].maxSeverity) themeScores[f.theme].maxSeverity = f.severity;
  });
  const rankedThemes = Object.entries(themeScores)
    .filter(([t]) => t !== 'General')
    .map(([theme, d]) => ({ theme, score: d.sources.size * 10 + d.maxSeverity, sources: [...d.sources], quotes: d.quotes }))
    .sort((a, b) => b.score - a.score).slice(0, 3);

  if (rankedThemes.length === 0) return NextResponse.json({ error: 'No findings yet. Run an Audit, Simulator, Spy, or Review first.' }, { status: 400 });

  // 🔥 compact fact sheet per theme — AI writes from THIS, not a blob
  function factSheet(theme: string): string {
    if (!facts) return 'No live data. Use only the evidence quote below.';
    const lines = [`Page title: ${facts.title || 'unknown'}`];
    if (theme === 'SEO') lines.push(`Body H1 present: ${facts.hasH1 ? `yes ("${facts.h1}")` : 'NO — only the browser tab title exists'}`);
    if (theme === 'CTA') lines.push(`Button/link labels found on page: ${facts.ctaCandidates.length ? facts.ctaCandidates.join(' | ') : 'NONE visible'}`);
    if (theme === 'Trust') lines.push(`Trust signals on page: ${facts.trust ? 'some present' : 'NONE (no testimonials/logos/badges/press found)'}`);
    if (theme === 'Pricing') lines.push(`Price found on page: ${facts.price || 'not shown'}`);
    if (web) lines.push(`Live web context: ${web.substring(0, 300)}`);
    return lines.join('\n');
  }

  const finalFixes = [];
  for (const item of rankedThemes) {
    const prompt = `You are an elite conversion copywriter. Write ONE fix for the "${item.theme}" problem on ${brand}.

VERIFIED LIVE FACTS (ground truth — use these, do not invent beyond them):
${factSheet(item.theme)}

Evidence hint: ${item.quotes[0]}

Write a JSON object with keys action, before, after:
- action: one short strategy sentence (<=120 chars).
- before: one short sentence describing the CURRENT bad state, using the live facts above (e.g. name the real title, the real button text, or "no H1 in body"). <=120 chars.
- after: ONE short, paste-ready line of real marketing copy the client can use, <=${AFTER_MAX} chars. It must be a COMPLETE sentence the client only lightly edits. If a specific proper noun or number is genuinely unknown (a real client name, a real metric, a real cert), put a single [BRACKET] for ONLY that detail inside the otherwise-complete sentence — never bracket the whole thing, never copy the facts verbatim, never write a paragraph.

Rules: no HTML tags, no {{tokens}}, no invented facts, no multi-sentence dumps. Return JSON only.`;

    const ai = await callGroq(prompt);
    const safeAfter = capSentence(ai.after, AFTER_MAX) || `Improve ${item.theme} using the live facts above.`;
    const safeBefore = capSentence(ai.before, AFTER_MAX) || (item.quotes[0] || 'Current state needs improvement.');
    const safeAction = capSentence(ai.action, 160) || `Improve ${item.theme} based on the live evidence.`;

    finalFixes.push({
      theme: item.theme,
      title: `Fix your ${item.theme.toLowerCase()}`,
      sources: item.sources,
      confidence: item.sources.length,
      evidence: item.quotes.slice(0, 3),
      action: safeAction, before: safeBefore, after: safeAfter,
      data_source: liveOk ? 'live-web' : 'audit-fallback',
    });
  }

  const plan = { engine_version: ENGINE_VERSION, fixes: finalFixes, generated_at: new Date().toISOString(), live_data: liveOk };
  await supabaseAdmin.from('growth_plans').delete().eq('user_id', userId);
  const { error: saveErr } = await supabaseAdmin.from('growth_plans').insert({ user_id: userId, plan_data: plan });
  if (saveErr) console.error('growth_plans save failed:', saveErr.message);
  return NextResponse.json(plan);
}