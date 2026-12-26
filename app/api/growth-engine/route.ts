import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';
import { scrapePage, searchWeb, crawlKeyPages } from '../../../lib/enrich';

const ENGINE_VERSION = 'v7-cta-aware';
const AFTER_MAX = 140;
const COPY_READY_MAX = 100;

// 🔥 Proper display titles (kills "Fix your cta")
const THEME_TITLES: Record<string, string> = {
  'CTA': 'Improve your call-to-action',
  'Trust': 'Add trust signals',
  'Speed': 'Improve load & interaction speed',
  'Performance': 'Improve Core Web Vitals',
  'Pricing': 'Clarify your pricing',
  'Mobile': 'Fix mobile experience',
  'Checkout': 'Streamline checkout',
  'SEO': 'Fix heading & meta structure',
  'Content': 'Tighten your copy',
};

// 🔥 Word-boundary keyword sets. Removed bare 'action'/'link'/'click'/'read' that caused
// "Inter-action" → CTA collisions. Performance/Speed checked BEFORE CTA.
const THEME_KEYWORDS: Record<string, string[]> = {
  'Performance': ['inp', 'lcp', 'cls', 'core web vitals', 'interaction to next paint', 'largest contentful', 'cumulative layout', 'first input'],
  'Speed': ['speed', 'load', 'performance', 'slow', 'optimize', 'image size', 'render', 'bundle'],
  'CTA': ['cta', 'call to action', 'call-to-action', 'button', 'subscribe', 'sign up', 'signup', 'get started', 'try free', 'book now', 'contact'],
  'Trust': ['trust', 'badge', 'testimonial', 'security', 'certification', 'guarantee', 'press mention'],
  'Pricing': ['price', 'cost', 'expensive', 'plan', 'subscription', 'fee', 'billing'],
  'Mobile': ['mobile', 'responsive', 'phone', 'tablet', 'viewport', 'tap target'],
  'Checkout': ['checkout', 'cart', 'payment', 'purchase', 'shipping'],
  'SEO': ['seo', 'meta', 'title', 'description', 'h1', 'heading', 'keyword', 'alt text'],
  'Content': ['content', 'copy', 'text', 'blog', 'article', 'typo', 'value proposition'],
};
const THEME_ORDER = ['Performance', 'Speed', 'CTA', 'Trust', 'Pricing', 'Mobile', 'Checkout', 'SEO', 'Content'];

function industryLens(industry: string): string {
  if (industry === 'local') return `This is a LOCAL SERVICE business. A good fix talks about: tap-to-call phone, visible hours + address + map, short booking form, thumb-friendly CTAs. Do NOT suggest SaaS pricing tables.`;
  if (industry === 'ecommerce') return `This is an E-COMMERCE store. A good fix talks about: visible "Add to Cart", shipping shown before checkout, trust badges near buy button, product reviews. Do NOT suggest blog/SEO depth.`;
  if (industry === 'saas') return `This is a SAAS / TECH product. A good fix talks about: one-line value prop, transparent pricing, social proof, action-oriented CTA.`;
  return `This is a GENERIC website. Use standard conversion best practices: clear H1, visible CTA, trust signals, complete footer.`;
}

function findTheme(text: string): string {
  if (!text) return 'General';
  const lower = ' ' + text.toLowerCase() + ' ';
  for (const theme of THEME_ORDER) {
    const kws = THEME_KEYWORDS[theme] || [];
    for (const k of kws) {
      const re = new RegExp(`(^|[^a-z0-9])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i');
      if (re.test(lower)) return theme;
    }
  }
  return 'General';
}

// 🔥 Deterministic CTA detection from the rendered page (markdown links OR raw HTML buttons).
// If the page HAS buttons, we never claim "no CTA" and never say "add a button."
function detectCtas(homepageText: string): string[] {
  if (!homepageText) return [];
  const found = new Set<string>();
  // Firecrawl markdown links: [Label](url)
  const mdLinks = homepageText.match(/\[([^\]\n]{2,40})\]\([^)]+\)/g) || [];
  mdLinks.forEach(m => {
    const label = m.replace(/^\[/, '').replace(/\]\(.*$/, '').trim();
    if (/^(start|browse|get|sign|try|book|contact|buy|join|create|request|see|view|shop|explore|claim)/i.test(label)) found.add(label);
  });
  // Raw HTML fallback: <button>..</button> or <a>..</a>
  const html = homepageText.match(/<(?:button|a)[^>]*>([^<]{2,40})<\/(?:button|a)>/gi) || [];
  html.forEach(m => {
    const label = m.replace(/<[^>]+>/g, '').trim();
    if (/^(start|browse|get|sign|try|book|contact|buy|join|create|request|see|view|shop|explore|claim)/i.test(label)) found.add(label);
  });
  return [...found].slice(0, 4);
}

function stripLeak(s: string): string {
  return (s || '').replace(/^(ACTION|BEFORE|AFTER|COPY_READY)\s*:\s*/i, '').replace(/```/g, '').trim();
}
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
    return { action: j.action || '', before: j.before || '', after: j.after || '', copy_ready: j.copy_ready || '' };
  } catch { return { action: '', before: '', after: '', copy_ready: '' }; }
}

async function callGroq(prompt: string) {
  const models = ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'];
  for (const model of models) {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }], temperature: 0.3, max_tokens: 700, response_format: { type: 'json_object' } }),
      });
      const data = await res.json();
      if (data.error) { console.error('Groq error', model, data.error); continue; }
      const c = data?.choices?.[0]?.message?.content;
      if (!c) continue;
      const parsed = parseJsonFix(c);
      if (!parsed.action && !parsed.before && !parsed.after && !parsed.copy_ready) { console.warn('empty payload', model); continue; }
      return parsed;
    } catch (e) { console.error('Groq fetch error', model, e); continue; }
  }
  return { action: '', before: '', after: '', copy_ready: '' };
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
  const { data: spy } = await supabaseAdmin.from('competitor_analyses').select('*').eq('user_id', userId).eq('status', 'completed').order('created_at', { ascending: false }).limit(1).single();
  const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url, industry').eq('user_id', userId).single();

  const productUrl = onboarding?.product_url || '';
  const industry = onboarding?.industry || 'generic';
  const brand = productUrl.replace(/^https?:\/\//, '').split('/')[0] || 'this product';

  const multiPageData = await crawlKeyPages(productUrl, industry).catch(() => '');
  const web = await searchWeb(`${brand} official site pricing features reviews`, 3).catch(() => '');

  const pages: Record<string, string> = {};
  if (multiPageData) {
    multiPageData.split('--- ').forEach(sec => {
      const m = sec.match(/^([A-Z]+) \(([^)]+)\) ---\n([\s\S]*)/);
      if (m) pages[m[1]] = m[3].trim();
    });
  }
  const liveOk = Object.keys(pages).length > 0;

  // 🔥 Detect real CTAs from the rendered homepage
  const detectedCtas = detectCtas(pages.HOMEPAGE || '');
  console.log('growth-engine live pages:', Object.keys(pages), 'industry:', industry, 'detectedCtas:', detectedCtas);

  // 🔥 ONLY real findings: Audit + Spy (no Simulator/Reviews — PMF tools, not audit tools)
  const findings: { theme: string; source: string; quote: string; severity: number }[] = [];
  if (audit?.audit_data?.findings) audit.audit_data.findings.forEach((f: any) => findings.push({ theme: findTheme(f.category + ' ' + f.finding), source: 'Audit', quote: f.finding, severity: f.risk === 'Critical' ? 3 : f.risk === 'High' ? 2 : 1 }));
  if (spy?.analysis?.fatal_flaws) spy.analysis.fatal_flaws.forEach((f: string) => findings.push({ theme: findTheme(f), source: 'Spy', quote: f, severity: 2 }));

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

  if (rankedThemes.length === 0) return NextResponse.json({ error: 'No findings yet. Run an Audit or Spy first.' }, { status: 400 });

  function getThemeContext(theme: string): string {
    let relevant: string[] = [];
    const push = (k: string, v?: string, n?: number) => { if (v) relevant.push(`${k}:\n` + (n ? v.substring(0, n) : v)); };
    if (theme === 'CTA' || theme === 'Mobile') { push('CONTACT PAGE', pages.CONTACT); push('HOMEPAGE', pages.HOMEPAGE, 700); }
    else if (theme === 'Trust') { push('ABOUT PAGE', pages.ABOUT); push('HOMEPAGE', pages.HOMEPAGE, 700); }
    else if (theme === 'Pricing') { push('PRICING PAGE', pages.PRICING); push('HOMEPAGE', pages.HOMEPAGE, 500); }
    else if (theme === 'Checkout') { push('SHOP PAGE', pages.SHOP); push('HOMEPAGE', pages.HOMEPAGE, 600); }
    else { push('HOMEPAGE', pages.HOMEPAGE); }
    if (web) relevant.push(`LIVE WEB CONTEXT:\n${web.substring(0, 400)}`);
    return relevant.join('\n\n') || 'No specific page data found. Use general best practices.';
  }

  const finalFixes = [];
  for (const item of rankedThemes) {
    const ctaPresent = item.theme === 'CTA' && detectedCtas.length > 0;

    // 🔥 If a CTA exists, override the (possibly stale) "no CTA" finding with real button names.
    const realEvidence = ctaPresent
      ? [`Crawler found CTA buttons on the rendered homepage: ${detectedCtas.map(b => `"${b}"`).join(', ')}.`]
      : item.quotes.slice(0, 3);

    const ctaDirective = ctaPresent
      ? `IMPORTANT: This page ALREADY HAS CTA buttons: ${detectedCtas.map(b => `"${b}"`).join(', ')}. Do NOT say "add a button" or "no CTA". The fix must IMPROVE the existing CTAs (clearer wording, higher contrast, better placement, stronger verb). The copy_ready must be an improved version of an EXISTING button label.`
      : `The page has no clear CTA; the fix may recommend adding one.`;

    const prompt = `You are an elite conversion copywriter. Write ONE fix for the "${item.theme}" problem on ${brand}.

${industryLens(industry)}

RELEVANT LIVE SITE DATA (ground truth — use this to write the fix):
${getThemeContext(item.theme)}

${ctaDirective}

Write a JSON object with keys action, before, after, copy_ready:
- action: one short strategy sentence (<=120 chars).
- before: one short sentence describing the CURRENT state. MUST start with "Crawler found: " and state exactly what the live data showed (e.g. ${ctaPresent ? `"Crawler found: CTAs present as ${detectedCtas.map(b => `"${b}"`).join(', ')} but contrast/wording can be improved."` : `"Crawler found: No clickable tel: link on /contact page, only plain text."`}). <=150 chars.
- after: ONE short, paste-ready line of real marketing copy the client can use, <=${AFTER_MAX} chars. If a fact is genuinely unknown, use a single [BRACKET] for ONLY that detail.
- copy_ready: A SPECIFIC, PASTE-READY text element grounded ONLY in the real page content above. ${ctaPresent ? 'Improve an EXISTING button label (e.g. a clearer, higher-contrast version of one of the detected buttons).' : 'Pick the single most useful element: new H1, meta description, button label, or trust-badge line.'} NEVER invent numbers, prices, or claims. <=${COPY_READY_MAX} chars.

Rules: no HTML tags, no {{tokens}}, no invented facts. Return JSON only.`;

    const ai = await callGroq(prompt);
    const safeAfter = capSentence(ai.after, AFTER_MAX) || (ctaPresent ? `Make the existing CTAs (${detectedCtas[0]}) higher-contrast and action-led.` : `Improve ${item.theme} using the live site data.`);
    const safeBefore = capSentence(ai.before, 150) || (ctaPresent ? `Crawler found: CTAs present as ${detectedCtas.map(b => `"${b}"`).join(', ')} but wording/contrast can be improved.` : (item.quotes[0] || 'Current state needs improvement.'));
    const safeAction = capSentence(ai.action, 160) || (ctaPresent ? 'Improve existing CTA clarity and contrast rather than adding new buttons.' : `Improve ${item.theme} based on the live evidence.`);
    const safeCopyReady = capSentence(ai.copy_ready, COPY_READY_MAX) || '';

    finalFixes.push({
      theme: item.theme,
      title: THEME_TITLES[item.theme] || `Fix your ${item.theme.toLowerCase()}`,
      sources: item.sources,
      confidence: item.sources.length,
      evidence: realEvidence,
      action: safeAction, before: safeBefore, after: safeAfter, copy_ready: safeCopyReady,
      cta_present: ctaPresent,
      detected_ctas: detectedCtas,
      data_source: liveOk ? 'live-web-deep' : 'audit-fallback',
      industry,
    });
  }

  const plan = { engine_version: ENGINE_VERSION, fixes: finalFixes, generated_at: new Date().toISOString(), live_data: liveOk, industry };
  await supabaseAdmin.from('growth_plans').delete().eq('user_id', userId);
  const { error: saveErr } = await supabaseAdmin.from('growth_plans').insert({ user_id: userId, plan_data: plan });
  if (saveErr) console.error('growth_plans save failed:', saveErr.message);
  return NextResponse.json(plan);
}