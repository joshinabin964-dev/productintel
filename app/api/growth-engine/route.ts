import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';
import { searchWeb, crawlKeyPages } from '../../../lib/enrich';

const ENGINE_VERSION = 'v13-plain-truth';
const AFTER_MAX = 160;
const COPY_READY_MAX = 100;

const THEME_TITLES: Record<string, string> = {
  'CTA': 'Improve your call-to-action',
  'Trust': 'Add trust signals',
  'Performance': 'Improve Core Web Vitals',
  'Speed': 'Improve load & interaction speed',
  'SEO': 'Fix heading & meta structure',
  'Footer': 'Add footer navigation',
  'Content': 'Tighten your copy',
};

function industryLens(industry: string): string {
  if (industry === 'local') return `LOCAL SERVICE: tap-to-call phone, visible hours+address, short form, big thumb CTAs.`;
  if (industry === 'ecommerce') return `E-COMMERCE: visible Add-to-Cart, shipping shown before checkout, real reviews.`;
  if (industry === 'saas') return `SAAS: one-line value prop, transparent pricing, real social proof, action CTA.`;
  return `GENERIC: clear H1, visible CTA, real third-party trust proof, complete footer.`;
}

// ---- Live detectors (run on the RENDERED homepage) ----
function detectCtas(text: string): string[] {
  if (!text) return [];
  const found = new Set<string>();
  const sum = text.match(/BUTTONS:\s*(.+)/i);
  if (sum) (sum[1].match(/"([^"]{2,50})"/g) || []).forEach(s => found.add(s.replace(/"/g, '')));
  (text.match(/\[([^\]\n]{2,40})\]\([^)]+\)/g) || []).forEach(m => {
    const l = m.replace(/^\[/, '').replace(/\]\(.*$/, '').trim();
    if (/^(start|browse|get|sign|try|book|contact|buy|join|create|request|see|view|shop|explore|claim|launch|discover)/i.test(l)) found.add(l);
  });
  (text.match(/<button[^>]*>([\s\S]*?)<\/button>/gi) || []).forEach(m => {
    const t = m.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (t && t.length <= 50) found.add(t);
  });
  return [...found];
}
function detectH1(text: string): string {
  const m = text.match(/H1:\s*(.+)/i);
  if (m) { const t = m[1].replace(/"none detected"/gi, '').trim(); if (t && t !== 'none detected') return t; }
  const md = text.match(/^#\s+(.+)$/m); if (md) return md[1].trim();
  const h = text.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (h) return h[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return '';
}
// Third-party proof ONLY. The page's own "reputation badges"/"scam-proof" are self-claims, not proof.
function detectTrust(text: string): boolean {
  return /testimonial|customer (quote|review|logos)|press (mention|featured)|as (seen|featured) in|certified by|award[- ]winning|trustpilot|clutch|g2\.io|4\.8 stars|reviews?\(\d/i.test(text);
}
function detectFooter(text: string): boolean {
  return /<footer[\s>]/i.test(text) || /privacy policy|terms of service|terms & conditions|©|copyright/i.test(text.toLowerCase());
}

// ---- LIVE PageSpeed ----
async function getLivePageSpeed(url: string) {
  try {
    const key = process.env.PAGESPEED_API_KEY || '';
    const res = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(url)}&strategy=mobile&category=performance&category=seo&category=accessibility${key ? `&key=${key}` : ''}`);
    if (!res.ok) return null;
    const d = await res.json();
    const a = d?.lighthouseResult?.audits || {};
    return {
      perf: Math.round((d?.lighthouseResult?.categories?.performance?.score || 0) * 100),
      lcp: a['largest-contentful-paint']?.numericValue,
      inp: (a['interaction-to-next-paint'] || a['interactive'])?.numericValue,
      cls: a['cumulative-layout-shift']?.numericValue,
    };
  } catch { return null; }
}

// ---- Plain-English scrub: kill dev jargon, never leave a half-technical tip ----
const JARGON = /code[- ]splitting|server[- ]side caching|critical rendering path|lazy[- ]?load|defer|non-?critical assets|javascript payload|bundle size|minif|hhydrat|render-blocking/i;
function plainify(s: string, theme: string): string {
  const t = (s || '').trim();
  if (!t || JARGON.test(t)) {
    if (theme === 'Performance' || theme === 'Speed') return "Your page reacts slowly when visitors tap buttons on a phone. Ask your developer to reduce heavy scripts and slow images so taps respond faster.";
    if (theme === 'CTA') return "Add one bold button near the top that says exactly what to do, like 'Start Selling for Free'.";
    if (theme === 'SEO') return "Give the page one clear main heading that says what you sell.";
    return `Fix the ${theme.toLowerCase()} issue using plain, simple wording.`;
  }
  return t;
}
// Never let an invented claim survive if it isn't on the page.
function scrubInvented(s: string, page: string): string {
  if (!s) return s;
  const risky = /no risk|no hassle|guaranteed|100%|award[- ]winning|featured in (top|leading)|trusted by (leading|top)|millions of|world'?s (best|first)|\b\d+% (off|save|discount)\b/i;
  if (risky.test(s) && !risky.test(page)) return s.replace(risky, '[Add a real, verified claim here]');
  return s;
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
  for (const model of ['openai/gpt-oss-20b', 'openai/gpt-oss-120b']) {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST', headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }], temperature: 0.3, max_tokens: 700, response_format: { type: 'json_object' } }),
      });
      const data = await res.json(); if (data.error) continue;
      const c = data?.choices?.[0]?.message?.content; if (!c) continue;
      const p = parseJsonFix(c);
      if (!p.action && !p.before && !p.after && !p.copy_ready) continue;
      return p;
    } catch { continue; }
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
  if (!productUrl) return NextResponse.json({ error: 'No URL found.' }, { status: 400 });
  const brand = productUrl.replace(/^https?:\/\//, '').split('/')[0] || 'this product';

  const multiPageData = await crawlKeyPages(productUrl, industry).catch(() => '');
  const pages: Record<string, string> = {};
  if (multiPageData) multiPageData.split('--- ').forEach(sec => { const m = sec.match(/^([A-Z]+) \(([^)]+)\) ---\n([\s\S]*)/); if (m) pages[m[1]] = m[3].trim(); });
  const homepageText = pages.HOMEPAGE || '';
  const liveOk = homepageText.length > 200;

  const ps = await getLivePageSpeed(productUrl);

  const ctas = detectCtas(homepageText);
  const h1 = detectH1(homepageText);
  const hasTrust = detectTrust(homepageText);
  const hasFooter = detectFooter(homepageText);

  // Problems ONLY from live truth. Feature exists = no card.
  const realProblems: { theme: string; source: string; quote: string; severity: number }[] = [];
  if (ps) {
    const inpPoor = ps.inp != null && ps.inp > 500;
    const lcpPoor = ps.lcp != null && ps.lcp > 4000;
    const clsPoor = ps.cls != null && ps.cls > 0.25;
    if (inpPoor || lcpPoor || clsPoor) {
      const bits: string[] = [];
      if (inpPoor) bits.push(`INP ${(ps.inp! / 1000).toFixed(1)}s (slow)`);
      if (lcpPoor) bits.push(`LCP ${(ps.lcp! / 1000).toFixed(1)}s (slow)`);
      if (clsPoor) bits.push(`layout shifts (${ps.cls!.toFixed(2)})`);
      realProblems.push({ theme: 'Performance', source: 'Live speed test', quote: bits.join(', ') + ' on mobile.', severity: 3 });
    }
  }
  if (liveOk) {
    if (ctas.length === 0) realProblems.push({ theme: 'CTA', source: 'Live page scan', quote: 'No clear call-to-action button found on the page.', severity: 3 });
    if (!h1) realProblems.push({ theme: 'SEO', source: 'Live page scan', quote: 'No main heading (H1) found on the page.', severity: 2 });
    if (!hasTrust) realProblems.push({ theme: 'Trust', source: 'Live page scan', quote: 'No third-party proof found (no customer quotes, press mentions, or real certifications).', severity: 2 });
    if (!hasFooter) realProblems.push({ theme: 'Footer', source: 'Live page scan', quote: 'No footer with contact or legal links found.', severity: 1 });
  }

  const topProblems = realProblems.sort((a, b) => b.severity - a.severity).slice(0, 3);
  if (topProblems.length === 0) {
    return NextResponse.json({ engine_version: ENGINE_VERSION, fixes: [], message: liveOk ? 'No critical issues found — your site looks healthy.' : 'Could not read the page. Check the URL is public and try again.', debug: { liveOk, ctas, h1, hasTrust, hasFooter, ps } });
  }

  const web = await searchWeb(`${brand} official site pricing features reviews`, 3).catch(() => '');

  // Deterministic, honest content for the risky themes. AI only for CTA/SEO/Content.
  const DETERMINISTIC: Record<string, { before: string; after: string; copy: string }> = {
    'Performance': {
      before: "Visitors on phones feel the page lag when they tap, so some leave before they buy.",
      after: "Your page reacts slowly when visitors tap buttons on a phone. Ask your developer to reduce heavy scripts and slow images so taps respond faster.",
      copy: "", // speed has no pasteable text -> box hidden
    },
    'Speed': {
      before: "A slow page makes people give up before they see what you sell.",
      after: "Ask your developer to shrink large images and cut scripts that aren't needed right away.",
      copy: "",
    },
    'Trust': {
      before: "New visitors see your claims but no proof from real customers, so they hesitate.",
      after: "Add genuine customer quotes and only the real security or verification marks you actually have. Do not add badges, awards, or press logos you don't own.",
      copy: "[Add a real customer quote here]",
    },
    'Footer': {
      before: "Visitors can't find contact details or legal pages, which lowers trust and hurts sales.",
      after: "Add a simple footer at the bottom of every page with links to your key pages and legal info.",
      copy: "About · Contact · Privacy Policy · Terms of Service",
    },
  };

  const finalFixes = [];
  for (const p of topProblems) {
    const det = DETERMINISTIC[p.theme];
    if (det) {
      finalFixes.push({
        theme: p.theme,
        title: THEME_TITLES[p.theme] || `Fix your ${p.theme.toLowerCase()}`,
        sources: [p.source],
        confidence: 1,
        evidence: [p.quote],
        action: `Address the ${p.theme.toLowerCase()} issue.`,
        before: det.before,
        after: det.after,
        copy_ready: det.copy,
        data_source: 'live-only',
      });
      continue;
    }
    // AI themes (CTA / SEO / Content)
    const ctx = (pages.HOMEPAGE ? `HOMEPAGE:\n${pages.HOMEPAGE.substring(0, 900)}` : 'No data.') + (web ? `\nWEB:\n${web.substring(0, 300)}` : '');
    const prompt = `You are an elite conversion expert. The user has a REAL, verified problem: "${p.quote}" (Theme: ${p.theme}).

${industryLens(industry)}

${ctx}

Write JSON with keys action, before, after, copy_ready:
- action: strategy sentence (<=120 chars), about THIS theme only.
- before: business impact in one plain sentence (<=150 chars) — what a visitor loses. Do NOT repeat the evidence.
- after: a clear ACTION in plain English a non-technical person understands (<=${AFTER_MAX} chars). NO technical jargon (no "code splitting", "caching", "defer", "lazy-load"). About THIS theme only.
- copy_ready: text the user can paste directly onto their site, grounded ONLY in the page above. If a fact/number/claim is not present, use [BRACKET]. Never a slogan, never a problem description. <=${COPY_READY_MAX} chars.
Rules: no HTML, no invented facts. Return JSON only.`;
    const ai = await callGroq(prompt);
    finalFixes.push({
      theme: p.theme,
      title: THEME_TITLES[p.theme] || `Fix your ${p.theme.toLowerCase()}`,
      sources: [p.source],
      confidence: 1,
      evidence: [p.quote],
      action: capSentence(plainify(scrubInvented(ai.action, homepageText), p.theme), 160) || `Address the ${p.theme.toLowerCase()} issue.`,
      before: capSentence(plainify(scrubInvented(ai.before, homepageText), p.theme), 150) || `This ${p.theme.toLowerCase()} issue hurts conversions.`,
      after: capSentence(plainify(scrubInvented(ai.after, homepageText), p.theme), AFTER_MAX) || `Fix the ${p.theme.toLowerCase()} issue in simple terms.`,
      copy_ready: capSentence(scrubInvented(ai.copy_ready, homepageText), COPY_READY_MAX) || '',
      data_source: 'live-only',
    });
  }

  const plan = { engine_version: ENGINE_VERSION, fixes: finalFixes, generated_at: new Date().toISOString(), live_data: liveOk, industry, debug: { liveOk, ctas, h1, hasTrust, hasFooter, ps } };
  await supabaseAdmin.from('growth_plans').delete().eq('user_id', userId);
  await supabaseAdmin.from('growth_plans').insert({ user_id: userId, plan_data: plan });
  return NextResponse.json(plan);
}