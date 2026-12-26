import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';
import { scrapePage, searchWeb, crawlKeyPages } from '../../../lib/enrich';

const ENGINE_VERSION = 'v10-problem-only';
const AFTER_MAX = 140;
const COPY_READY_MAX = 100;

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

const THEME_KEYWORDS: Record<string, string[]> = {
  'Performance': ['inp', 'lcp', 'cls', 'core web vitals', 'interaction to next paint', 'largest contentful', 'cumulative layout'],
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
    for (const k of THEME_KEYWORDS[theme] || []) {
      const re = new RegExp(`(^|[^a-z0-9])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i');
      if (re.test(lower)) return theme;
    }
  }
  return 'General';
}

// 🔥 Detect CTAs from rendered HTML
function detectCtas(homepageText: string): string[] {
  if (!homepageText) return [];
  const found = new Set<string>();
  const sumMatch = homepageText.match(/BUTTONS:\s*(.+)/i);
  if (sumMatch) {
    const raw = sumMatch[1].replace(/"none detected"/gi, '');
    (raw.match(/"([^"]{2,50})"/g) || []).forEach(s => found.add(s.replace(/"/g, '')));
  }
  (homepageText.match(/\[([^\]\n]{2,40})\]\([^)]+\)/g) || []).forEach(m => {
    const label = m.replace(/^\[/, '').replace(/\]\(.*$/, '').trim();
    if (/^(start|browse|get|sign|try|book|contact|buy|join|create|request|see|view|shop|explore|claim|launch|discover)/i.test(label)) found.add(label);
  });
  (homepageText.match(/<button[^>]*>([\s\S]*?)<\/button>/gi) || []).forEach(m => {
    const t = m.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (t && t.length <= 50) found.add(t);
  });
  return [...found].slice(0, 5);
}

function detectH1(homepageText: string): string {
  const m = homepageText.match(/H1:\s*(.+)/i);
  if (m) { const t = m[1].replace(/"none detected"/gi, '').trim(); if (t) return t; }
  const md = homepageText.match(/^#\s+(.+)$/m);
  if (md) return md[1].trim();
  const h = homepageText.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (h) return h[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return '';
}

// 🔥 PROBLEM DETECTION: Only flag a theme if there's actually a problem
function hasProblem(theme: string, detectedCtas: string[], detectedH1: string, homepageText: string): boolean {
  if (theme === 'CTA') return detectedCtas.length === 0; // No CTA fix if buttons exist
  if (theme === 'SEO') return !detectedH1; // No heading fix if H1 exists
  if (theme === 'Trust') return !/testimonial|badge|certification|press mention|security seal/i.test(homepageText);
  if (theme === 'Performance') return /inp.*poor|lcp.*poor|cls.*poor/i.test(homepageText);
  // For other themes, assume problem exists (can't easily detect from crawl)
  return true;
}

function stripLeak(s: string): string { return (s || '').replace(/^(ACTION|BEFORE|AFTER|COPY_READY)\s*:\s*/i, '').replace(/```/g, '').trim(); }
function capSentence(s: string, max = AFTER_MAX): string {
  const t = stripLeak(s); if (!t) return '';
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const last = Math.max(cut.lastIndexOf('.'), cut.lastIndexOf('!'), cut.lastIndexOf('?'));
  return last > 40 ? cut.slice(0, last + 1) : cut.replace(/\s+\S*$/, '') + '…';
}
function parseJsonFix(content: string) {
  try { const t = (content || '').replace(/```json/gi, '').replace(/```/g, '').trim(); const j = JSON.parse(t); return { action: j.action || '', before: j.before || '', after: j.after || '', copy_ready: j.copy_ready || '' }; }
  catch { return { action: '', before: '', after: '', copy_ready: '' }; }
}
async function callGroq(prompt: string) {
  const models = ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'];
  for (const model of models) {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST', headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }], temperature: 0.3, max_tokens: 800, response_format: { type: 'json_object' } }),
      });
      const data = await res.json();
      if (data.error) { console.error('Groq error', model, data.error); continue; }
      const c = data?.choices?.[0]?.message?.content; if (!c) continue;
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
  const body = await request.json().catch(() => ({}));
  let productUrl = body.url || '';
  let industry = 'generic';
  if (!productUrl) {
    const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url, industry').eq('user_id', userId).single();
    productUrl = onboarding?.product_url || ''; industry = onboarding?.industry || 'generic';
  }
  if (!productUrl) return NextResponse.json({ error: 'No URL provided and no onboarding URL found.' }, { status: 400 });
  const brand = productUrl.replace(/^https?:\/\//, '').split('/')[0] || 'this product';

  const multiPageData = await crawlKeyPages(productUrl, industry).catch(() => '');
  const web = await searchWeb(`${brand} official site pricing features reviews`, 3).catch(() => '');
  const pages: Record<string, string> = {};
  if (multiPageData) multiPageData.split('--- ').forEach(sec => { const m = sec.match(/^([A-Z]+) \(([^)]+)\) ---\n([\s\S]*)/); if (m) pages[m[1]] = m[3].trim(); });
  const liveOk = Object.keys(pages).length > 0;

  const detectedCtas = detectCtas(pages.HOMEPAGE || '');
  const detectedH1 = detectH1(pages.HOMEPAGE || '');
  console.log('v10 homepage len:', (pages.HOMEPAGE || '').length, 'ctas:', detectedCtas, 'h1:', detectedH1);

  // 🔥 Build findings ONLY for themes with real problems
  const findings: { theme: string; source: string; quote: string; severity: number }[] = [];
  
  // CTA: only flag if no buttons found
  if (detectedCtas.length === 0) {
    findings.push({ theme: 'CTA', source: 'Live Crawl', quote: 'No clear CTA buttons detected on the homepage.', severity: 3 });
  }
  
  // SEO/H1: only flag if no H1 found
  if (!detectedH1) {
    findings.push({ theme: 'SEO', source: 'Live Crawl', quote: 'No H1 heading detected on the homepage.', severity: 2 });
  }
  
  // Trust: only flag if no trust signals found
  if (!/testimonial|badge|certification|press mention|security seal/i.test(pages.HOMEPAGE || '')) {
    findings.push({ theme: 'Trust', source: 'Live Crawl', quote: 'No trust signals (testimonials, badges, certifications) detected on the homepage.', severity: 2 });
  }

  // Spy data (optional)
  const { data: spy } = await supabaseAdmin.from('competitor_analyses').select('*').eq('user_id', userId).eq('status', 'completed').order('created_at', { ascending: false }).limit(1).single();
  if (spy?.analysis?.fatal_flaws) {
    spy.analysis.fatal_flaws.forEach((f: string) => {
      const theme = findTheme(f);
      if (hasProblem(theme, detectedCtas, detectedH1, pages.HOMEPAGE || '')) {
        findings.push({ theme, source: 'Spy', quote: f, severity: 2 });
      }
    });
  }

  // Group by theme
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

  if (rankedThemes.length === 0) {
    return NextResponse.json({ engine_version: ENGINE_VERSION, fixes: [], generated_at: new Date().toISOString(), live_data: liveOk, industry, message: 'No critical issues found. Your site looks good!' });
  }

  function getThemeContext(theme: string): string {
    let relevant: string[] = [];
    const push = (k: string, v?: string, n?: number) => { if (v) relevant.push(`${k}:\n` + (n ? v.substring(0, n) : v)); };
    if (theme === 'CTA' || theme === 'Mobile') { push('CONTACT PAGE', pages.CONTACT); push('HOMEPAGE', pages.HOMEPAGE, 900); }
    else if (theme === 'Trust') { push('ABOUT PAGE', pages.ABOUT); push('HOMEPAGE', pages.HOMEPAGE, 900); }
    else if (theme === 'Pricing') { push('PRICING PAGE', pages.PRICING); push('HOMEPAGE', pages.HOMEPAGE, 600); }
    else if (theme === 'Checkout') { push('SHOP PAGE', pages.SHOP); push('HOMEPAGE', pages.HOMEPAGE, 700); }
    else { push('HOMEPAGE', pages.HOMEPAGE, 1100); }
    if (web) relevant.push(`LIVE WEB CONTEXT:\n${web.substring(0, 400)}`);
    return relevant.join('\n\n') || 'No specific page data found.';
  }

  const finalFixes = [];
  for (const item of rankedThemes) {
    const realEvidence = item.quotes.slice(0, 3);
    
    const prompt = `You are an elite conversion copywriter. Write ONE fix for the "${item.theme}" problem on ${brand}.

${industryLens(industry)}

RELEVANT LIVE SITE DATA (ground truth):
${getThemeContext(item.theme)}

Evidence from scan: ${realEvidence.join('; ')}

Write a JSON object with keys action, before, after, copy_ready:
- action: one short strategy sentence (<=120 chars). Describe WHAT to change, not marketing copy.
- before: one short sentence describing the BUSINESS IMPACT of the problem (<=150 chars). Explain what visitors lose or why this hurts conversions. Do NOT repeat the evidence.
- after: ONE clear action describing WHAT TO CHANGE (<=${AFTER_MAX} chars). Example: "Add a high-contrast button labeled 'Start Selling for Free' above the fold." Do NOT write marketing slogans.
- copy_ready: A SPECIFIC, PASTE-READY text element grounded ONLY in the real page content. If a claim, number, or promise is not found in the crawled data, use [BRACKETED] placeholder. NEVER invent "no risk", "guaranteed", or similar claims. <=${COPY_READY_MAX} chars.

Rules: no HTML tags, no invented facts, no marketing slogans in "after". Return JSON only.`;

    const ai = await callGroq(prompt);
    const safeAfter = capSentence(ai.after, AFTER_MAX) || `Fix the ${item.theme.toLowerCase()} issue based on the live evidence.`;
    const safeBefore = capSentence(ai.before, 150) || `This ${item.theme.toLowerCase()} issue may hurt conversions.`;
    const safeAction = capSentence(ai.action, 160) || `Address the ${item.theme.toLowerCase()} issue.`;
    const safeCopyReady = capSentence(ai.copy_ready, COPY_READY_MAX) || '';

    finalFixes.push({
      theme: item.theme,
      title: THEME_TITLES[item.theme] || `Fix your ${item.theme.toLowerCase()}`,
      sources: item.sources,
      confidence: item.sources.length,
      evidence: realEvidence,
      action: safeAction,
      before: safeBefore,
      after: safeAfter,
      copy_ready: safeCopyReady,
      data_source: liveOk ? 'live-web-deep' : 'crawl-fallback',
      industry,
    });
  }

  const plan = {
    engine_version: ENGINE_VERSION,
    fixes: finalFixes,
    generated_at: new Date().toISOString(),
    live_data: liveOk,
    industry,
    debug: { homepage_length: (pages.HOMEPAGE || '').length, detected_ctas: detectedCtas, detected_h1: detectedH1, pages_found: Object.keys(pages) },
  };
  await supabaseAdmin.from('growth_plans').delete().eq('user_id', userId);
  const { error: saveErr } = await supabaseAdmin.from('growth_plans').insert({ user_id: userId, plan_data: plan });
  if (saveErr) console.error('growth_plans save failed:', saveErr.message);
  return NextResponse.json(plan);
}