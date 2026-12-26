import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';
import { scrapePage, searchWeb, crawlKeyPages } from '../../../lib/enrich';

const ENGINE_VERSION = 'v11-verify-only';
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
  'Footer': 'Add footer navigation',
};

const THEME_KEYWORDS: Record<string, string[]> = {
  'Performance': ['inp', 'lcp', 'cls', 'core web vitals'],
  'Speed': ['speed', 'load', 'performance', 'slow'],
  'CTA': ['cta', 'call to action', 'button', 'subscribe', 'sign up'],
  'Trust': ['trust', 'badge', 'testimonial', 'security', 'certification'],
  'Pricing': ['price', 'cost', 'expensive', 'plan'],
  'Mobile': ['mobile', 'responsive', 'viewport'],
  'Checkout': ['checkout', 'cart', 'payment'],
  'SEO': ['seo', 'meta', 'title', 'h1', 'heading'],
  'Content': ['content', 'copy', 'text', 'blog'],
  'Footer': ['footer', 'navigation', 'contact info', 'legal'],
};

function industryLens(industry: string): string {
  if (industry === 'local') return `LOCAL SERVICE: Focus on phone, address, hours, short forms.`;
  if (industry === 'ecommerce') return `E-COMMERCE: Focus on cart, shipping, trust badges.`;
  if (industry === 'saas') return `SAAS: Focus on value prop, pricing, social proof.`;
  return `GENERIC: Focus on clear H1, CTA, trust, footer.`;
}

function findTheme(text: string): string {
  if (!text) return 'General';
  const lower = ' ' + text.toLowerCase() + ' ';
  for (const theme of Object.keys(THEME_KEYWORDS)) {
    for (const k of THEME_KEYWORDS[theme]) {
      const re = new RegExp(`(^|[^a-z0-9])${k}([^a-z0-9]|$)`, 'i');
      if (re.test(lower)) return theme;
    }
  }
  return 'General';
}

// 🔥 DETECTORS: Check if the feature actually exists on the live page
function detectCtas(text: string): string[] {
  if (!text) return [];
  const found = new Set<string>();
  // Check for BUTTONS line from our new enricher
  const sumMatch = text.match(/BUTTONS:\s*(.+)/i);
  if (sumMatch) {
    (sumMatch[1].match(/"([^"]{2,50})"/g) || []).forEach(s => found.add(s.replace(/"/g, '')));
  }
  // Check markdown links
  (text.match(/\[([^\]\n]{2,40})\]\([^)]+\)/g) || []).forEach(m => {
    const label = m.replace(/^\[/, '').replace(/\]\(.*$/, '').trim();
    if (/^(start|browse|get|sign|try|book|contact|buy|join|create|request|see|view|shop|explore|claim|launch|discover)/i.test(label)) found.add(label);
  });
  return [...found];
}

function detectH1(text: string): string {
  const m = text.match(/H1:\s*(.+)/i);
  if (m) { const t = m[1].replace(/"none detected"/gi, '').trim(); if (t && t !== 'none detected') return t; }
  const md = text.match(/^#\s+(.+)$/m);
  if (md) return md[1].trim();
  const h = text.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (h) return h[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return '';
}

function detectTrust(text: string): boolean {
  return /testimonial|badge|certification|press mention|security seal|review/i.test(text);
}

function detectFooter(text: string): boolean {
  return /<footer[\s>]/i.test(text) || /footer.*navigation|contact|legal/i.test(text.toLowerCase());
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
      if (data.error) continue;
      const c = data?.choices?.[0]?.message?.content; if (!c) continue;
      const parsed = parseJsonFix(c);
      if (!parsed.action && !parsed.before && !parsed.after && !parsed.copy_ready) continue;
      return parsed;
    } catch (e) { continue; }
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

  // 1. Get Live Data
  const multiPageData = await crawlKeyPages(productUrl, industry).catch(() => '');
  const pages: Record<string, string> = {};
  if (multiPageData) multiPageData.split('--- ').forEach(sec => { const m = sec.match(/^([A-Z]+) \(([^)]+)\) ---\n([\s\S]*)/); if (m) pages[m[1]] = m[3].trim(); });
  
  const homepageText = pages.HOMEPAGE || '';
  const detectedCtas = detectCtas(homepageText);
  const detectedH1 = detectH1(homepageText);
  const hasTrust = detectTrust(homepageText);
  const hasFooter = detectFooter(homepageText);

  // 2. Get Audit Findings (The "Complaints")
  const { data: audit } = await supabaseAdmin.from('website_audits').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(1).single();
  const auditFindings = audit?.audit_data?.findings || [];

  // 3. VERIFY: Filter out complaints that are actually fixed on the live site
  const realProblems = [];
  
  for (const finding of auditFindings) {
    const theme = findTheme(finding.category + ' ' + finding.finding);
    let isValidProblem = true;

    // 🔥 THE BRAIN CHECK: If the live site has it, it's not a problem anymore.
    if (theme === 'CTA' && detectedCtas.length > 0) isValidProblem = false;
    if (theme === 'SEO' && detectedH1) isValidProblem = false;
    if (theme === 'Trust' && hasTrust) isValidProblem = false;
    if (theme === 'Footer' && hasFooter) isValidProblem = false;

    if (isValidProblem) {
      realProblems.push({ theme, source: 'Audit', quote: finding.finding, severity: finding.risk === 'Critical' ? 3 : 2 });
    }
  }

  // If no problems found in audit, check live data for obvious missing things (fallback)
  if (realProblems.length === 0) {
    if (!hasTrust) realProblems.push({ theme: 'Trust', source: 'Live Crawl', quote: 'No trust signals found.', severity: 2 });
    if (!hasFooter) realProblems.push({ theme: 'Footer', source: 'Live Crawl', quote: 'No footer found.', severity: 1 });
  }

  // Take top 3
  const topProblems = realProblems.sort((a, b) => b.severity - a.severity).slice(0, 3);

  if (topProblems.length === 0) {
    return NextResponse.json({ engine_version: ENGINE_VERSION, fixes: [], message: 'No critical issues found.' });
  }

  // 4. Generate Fixes ONLY for real problems
  const finalFixes = [];
  for (const problem of topProblems) {
    const context = pages.HOMEPAGE ? `HOMEPAGE DATA:\n${pages.HOMEPAGE.substring(0, 1000)}` : 'No data.';
    
    const prompt = `You are an elite conversion expert. The user has a REAL problem: "${problem.quote}" (Theme: ${problem.theme}).
    
    ${industryLens(industry)}
    
    ${context}
    
    Write a JSON object with keys action, before, after, copy_ready:
    - action: Strategy sentence (<=120 chars).
    - before: Business impact of THIS SPECIFIC PROBLEM (<=150 chars). E.g. "Visitors leave because they don't see social proof." Do NOT repeat the evidence.
    - after: Clear action to fix it (<=${AFTER_MAX} chars). E.g. "Add a high-contrast button..." or "Add 3 customer testimonials...".
    - copy_ready: A specific text element to fix it. If you need a fact/number not in the data, use [BRACKET]. NEVER invent claims like "no risk" or "guaranteed". <=${COPY_READY_MAX} chars.
    
    Rules: No HTML. No invented facts. Return JSON only.`;

    const ai = await callGroq(prompt);
    
    finalFixes.push({
      theme: problem.theme,
      title: THEME_TITLES[problem.theme] || `Fix ${problem.theme}`,
      sources: [problem.source],
      confidence: 1,
      evidence: [problem.quote],
      action: capSentence(ai.action, 160) || `Fix the ${problem.theme} issue.`,
      before: capSentence(ai.before, 150) || `This ${problem.theme} issue hurts conversions.`,
      after: capSentence(ai.after, AFTER_MAX) || `Address the ${problem.theme} issue.`,
      copy_ready: capSentence(ai.copy_ready, COPY_READY_MAX) || '',
      data_source: 'live-verified',
    });
  }

  const plan = { engine_version: ENGINE_VERSION, fixes: finalFixes, generated_at: new Date().toISOString(), live_data: true, industry };
  await supabaseAdmin.from('growth_plans').delete().eq('user_id', userId);
  await supabaseAdmin.from('growth_plans').insert({ user_id: userId, plan_data: plan });
  
  return NextResponse.json(plan);
}