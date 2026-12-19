import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';
import { scrapePage, searchWeb } from '../../../lib/enrich';

const ENGINE_VERSION = 'v4-oss';
const MAX_AFTER_CHARS = 320; // 🔥 anything longer is a dump, not a fix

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

// 🔥 Strip markdown fences and trim
function clean(s: string): string {
  if (!s) return '';
  return s.replace(/```/g, '').replace(/^[\s"']+|[\s"']+$/g, '').trim();
}

// 🔥 If AFTER is over the cap, it's a dump — replace with a safe template
function safeAfter(raw: string, theme: string, brand: string): string {
  const c = clean(raw);
  if (!c) return `[ADD REAL ${theme.toUpperCase()} COPY FOR ${brand}]`;
  if (c.length > MAX_AFTER_CHARS) return `[WRITE A SHORT ${theme.toUpperCase()} FIX FOR ${brand} — UNDER 200 CHARS]`;
  return c;
}

function safeBefore(raw: string, fallback: string): string {
  const c = clean(raw);
  return c.length > 0 ? c : fallback;
}

// 🔥 JSON parser — no regex, no keyword guessing
function parseJsonFix(content: string): { action: string; before: string; after: string } {
  try {
    const t = content.replace(/```json/gi, '').replace(/```/g, '').trim();
    const j = JSON.parse(t);
    return {
      action: clean(j.action || ''),
      before: clean(j.before || ''),
      after: clean(j.after || ''),
    };
  } catch {
    return { action: '', before: '', after: '' };
  }
}

async function callGroq(prompt: string): Promise<{ action: string; before: string; after: string }> {
  const models = ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'];
  for (const model of models) {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.2,
          max_tokens: 1500,
          response_format: { type: 'json_object' }, // 🔥 FORCE JSON
        }),
      });
      const data = await res.json();
      if (data.error) { console.error('Groq error', model, data.error); continue; }
      const content = data?.choices?.[0]?.message?.content;
      if (!content) continue;
      return parseJsonFix(content);
    } catch (e) {
      console.error('Groq fetch error', model, e);
      continue;
    }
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

  // 🔥 LIVE WEB: re-scrape the user's CURRENT page + live search for real brand facts
  let liveSiteText = '';
  let liveWebFacts = '';
  let liveOk = false;
  if (productUrl) {
    const [scraped, web] = await Promise.all([
      scrapePage(productUrl).catch(() => ''),
      searchWeb(`${brand} official site pricing features reviews`, 4).catch(() => ''),
    ]);
    liveSiteText = (scraped || '').substring(0, 2200);
    liveWebFacts = (web || '').substring(0, 1500);
    liveOk = liveSiteText.length > 80 || liveWebFacts.length > 80;
    console.log('growth-engine live fetch:', { liveOk, siteLen: liveSiteText.length, webLen: liveWebFacts.length });
  }

  const findings: { theme: string; source: string; quote: string; severity: number }[] = [];

  if (audit?.audit_data?.findings) {
    audit.audit_data.findings.forEach((f: any) => {
      findings.push({ theme: findTheme(f.category + ' ' + f.finding), source: 'Audit', quote: f.finding, severity: f.risk === 'Critical' ? 3 : f.risk === 'High' ? 2 : 1 });
    });
  }
  if (sim?.segment_results) {
    sim.segment_results.filter((s: any) => s.hostile).forEach((s: any) => {
      findings.push({ theme: findTheme(s.objection), source: 'Simulator', quote: `${s.tribe}: ${s.objection}`, severity: 3 });
    });
  }
  if (spy?.analysis?.fatal_flaws) {
    spy.analysis.fatal_flaws.forEach((f: string) => {
      findings.push({ theme: findTheme(f), source: 'Spy', quote: f, severity: 2 });
    });
  }
  if (review?.review_analysis?.what_users_hate) {
    review.review_analysis.what_users_hate.forEach((h: any) => {
      const text = typeof h === 'string' ? h : h.text;
      findings.push({ theme: findTheme(text), source: 'Reviews', quote: text, severity: 2 });
    });
  }

  const themeScores: Record<string, { sources: Set<string>; quotes: string[]; maxSeverity: number }> = {};
  findings.forEach(f => {
    if (!themeScores[f.theme]) themeScores[f.theme] = { sources: new Set(), quotes: [], maxSeverity: 0 };
    themeScores[f.theme].sources.add(f.source);
    themeScores[f.theme].quotes.push(f.quote);
    if (f.severity > themeScores[f.theme].maxSeverity) themeScores[f.theme].maxSeverity = f.severity;
  });

  const rankedThemes = Object.entries(themeScores)
    .filter(([theme]) => theme !== 'General')
    .map(([theme, data]) => ({ theme, score: data.sources.size * 10 + data.maxSeverity, sources: Array.from(data.sources), quotes: data.quotes }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  if (rankedThemes.length === 0) {
    return NextResponse.json({ error: 'No findings yet. Run an Audit, Simulator, Spy, or Review first.' }, { status: 400 });
  }

  const finalFixes = [];
  for (const item of rankedThemes) {
    const liveBlock = liveOk
      ? `LIVE SITE SNAPSHOT (current ground truth for the page):\n${liveSiteText || '(homepage scrape empty)'}\n\nLIVE WEB FACTS (real-time public info):\n${liveWebFacts || '(no live web facts found)'}`
      : `LIVE DATA UNAVAILABLE. Rely ONLY on the prior audit evidence below, and use bracketed slots for anything you cannot confirm.`;

    // 🔥 JSON prompt — model must return valid JSON, no free-form text
    const prompt = `You are a conversion expert writing fixes for ${brand}.
Problem theme: ${item.theme}
Prior audit evidence (may be stale): ${item.quotes[0]}

${liveBlock}

Return ONLY a JSON object with keys "action", "before", "after". No markdown, no prose outside the JSON.

Rules for "after" (non-negotiable):
1. NEVER invent a client name, metric, percentage, publication, award, certification, or customer quote. If it is not in the LIVE data above, it does not exist.
2. For any fact the client must supply, write a bracketed slot: [ADD YOUR REAL CLIENT LOGOS], [INSERT A REAL METRIC], [REAL CUSTOMER NAME + QUOTE], [LIST YOUR ACTUAL CERTIFICATIONS].
3. Keep "after" under 200 characters. It must be a short, paste-ready template, NOT a full marketing page.
4. No HTML tags, no {{tokens}}, no fake specifics.

Rules for "before": describe the current bad state in one short sentence, drawn from the live snapshot if available.

Example JSON:
{"action":"Add a trust section","before":"No trust signals visible on the homepage","after":"Trusted by [ADD YOUR REAL CLIENT LOGOS]. '[INSERT A REAL CUSTOMER QUOTE]' — [REAL CUSTOMER NAME]."}`;

    const ai = await callGroq(prompt);

    const safeAfterVal = safeAfter(ai.after, item.theme, brand);
    const safeBeforeVal = safeBefore(ai.before, item.quotes[0] || 'Current state needs improvement.');
    const safeActionVal = clean(ai.action) || `Improve ${item.theme} using the live evidence.`;

    finalFixes.push({
      theme: item.theme,
      title: `Fix your ${item.theme.toLowerCase()}`,
      sources: item.sources,
      confidence: item.sources.length,
      evidence: item.quotes.slice(0, 3),
      action: safeActionVal,
      before: safeBeforeVal,
      after: safeAfterVal,
      data_source: liveOk ? 'live-web' : 'audit-fallback',
    });
  }

  const plan = { engine_version: ENGINE_VERSION, fixes: finalFixes, generated_at: new Date().toISOString(), live_data: liveOk };

  await supabaseAdmin.from('growth_plans').delete().eq('user_id', userId);
  const { error: saveErr } = await supabaseAdmin.from('growth_plans').insert({ user_id: userId, plan_data: plan });
  if (saveErr) console.error('growth_plans save failed:', saveErr.message);

  return NextResponse.json(plan);
}