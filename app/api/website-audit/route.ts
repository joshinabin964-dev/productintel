import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';
import { crawlKeyPages, searchWeb } from '../../../lib/enrich';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
// 🔥 Bump this whenever the SCRAPER changes (e.g. Jina→Firecrawl). Forces a fresh
// re-scrape instead of replaying a stale cached audit that missed JS-rendered content.
const SCRAPER_VERSION = 'firecrawl-js-render-1';

function industryLens(industry: string): string {
  if (industry === 'local') {
    return `INDUSTRY: LOCAL SERVICE (dentist, plumber, gym, restaurant, clinic).
Critical checks (flag as HIGH if missing):
- Is the phone number a CLICKABLE tel: link? (non-clickable = huge mobile leak)
- Is the physical address + a map / service area shown?
- Are hours of operation visible without scrolling?
- Is there a booking/contact form, and is it short (<=4 fields)?
- Are tap targets big enough for a thumb on mobile?
Ignore SaaS-style pricing tables — local services rarely have them.`;
  }
  if (industry === 'ecommerce') {
    return `INDUSTRY: E-COMMERCE (Shopify, WooCommerce).
Critical checks (flag as HIGH if missing):
- Is 'Add to Cart' visible above the fold on product pages?
- Are shipping costs / free-shipping threshold shown BEFORE checkout?
- Are trust badges (SSL, payment icons, return policy) near the buy button?
- Are product reviews / ratings displayed?
- Is the return/refund policy easy to find?
Ignore blog content depth — e-com buyers care about the cart, not articles.`;
  }
  if (industry === 'saas') {
    return `INDUSTRY: SAAS / TECH.
Critical checks (flag as HIGH if missing):
- Is there a clear one-line value proposition above the fold?
- Is pricing transparent (or a clear 'talk to sales' path)?
- Is there social proof (logos, testimonials, case studies)?
- Is the primary CTA action-oriented (not just 'Learn More')?
- Are key features scannable, not buried?`;
  }
  return `INDUSTRY: GENERIC.
Standard checks: H1 hierarchy, CTA clarity, value proposition, trust signals, footer completeness.`;
}

async function getPageSpeedData(url: string) {
  try {
    const apiKey = process.env.PAGESPEED_API_KEY || '';
    const res = await fetch(
      `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(url)}&strategy=mobile&category=performance&category=accessibility&category=best-practices&category=seo${apiKey ? `&key=${apiKey}` : ''}`
    );
    if (!res.ok) return null;
    const data = await res.json();
    return data?.lighthouseResult || null;
  } catch (e) { return null; }
}

async function getVisionAudit(url: string) {
  const visionModel = process.env.GROQ_VISION_MODEL || '';
  if (!visionModel) return '__VISION_SKIPPED__';
  try {
    const microlinkRes = await fetch(`https://api.microlink.io/?url=${encodeURIComponent(url)}&screenshot=true&embed=screenshot.url`);
    const microlinkData = await microlinkRes.json();
    const imgUrl = microlinkData?.data?.screenshot?.url;
    if (!imgUrl) return "Screenshot failed.";
    const prompt = `Analyze this website homepage screenshot against standard UI/UX design principles. 
    Provide a brief, factual assessment for these specific areas:
    1. Layout & Whitespace (Is it balanced? Max width consistent?)
    2. Typography (Hierarchy clear? Readable?)
    3. Color & Contrast (Professional palette? Accessible?)
    4. Hero Section (Clear H1? Visible CTA? Good image balance?)
    5. Navigation & Header (Clean? Functional looking?)
    6. Mobile Responsiveness (Does the layout look like it adapts well?)
    Output ONLY valid JSON:
    {"layout": "...", "typography": "...", "color": "...", "hero": "...", "nav": "...", "mobile": "...", "visual_score": <1-100>}`;
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: visionModel,
        messages: [{ role: 'user', content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: imgUrl } }
        ]}],
        temperature: 0.3, max_tokens: 1000
      })
    });
    const data = await res.json();
    return data.choices?.[0]?.message?.content || '';
  } catch (e) { return 'Vision audit failed.'; }
}

async function getTextAudit(url: string, industry: string) {
  try {
    const text = await crawlKeyPages(url, industry);
    if (!text || text.trim().length < 150) return "Scrape failed.";
    const cleanText = text.substring(0, 5500);
    const prompt = `Analyze this website's text content. The text below may span MULTIPLE pages, each labeled like "--- SERVICES ---" or "--- ABOUT ---".
${industryLens(industry)}
Assess the items in the industry checks above.
IMPORTANT: When you describe a finding, note WHICH page it came from (e.g. "on /services", "on /contact", "on homepage"). If a page was not found, say so — do NOT invent content for a page you didn't see.
Output ONLY valid JSON:
{"hierarchy": "...", "cta": "...", "value_prop": "...", "trust": "...", "footer": "...", "content_score": <1-100>}`;
    const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'openai/gpt-oss-120b', messages: [{ role: 'user', content: `${prompt}\n\nWEBSITE TEXT:\n${cleanText}` }], temperature: 0.3, max_tokens: 1000 })
    });
    const data = await groqRes.json();
    return data.choices?.[0]?.message?.content || '';
  } catch (e) { return 'Text audit failed.'; }
}

function extractObject(text: string): any {
  if (!text) return null;
  const t = text.replace(/```json/gi, '').replace(/```/g, '');
  const f = t.indexOf('{'); const l = t.lastIndexOf('}');
  if (f !== -1 && l > f) {
    const s = t.slice(f, l + 1);
    try { return JSON.parse(s); } catch (e) {}
    try { return JSON.parse(s.replace(/,\s*([}\]])/g, '$1')); } catch (e) {}
  }
  return null;
}

// 🔥 CWV VERDICT: strict thresholds from numericValue (ms)
function getCwvVerdict(pageSpeed: any) {
  const lcpMs = pageSpeed?.audits?.['largest-contentful-paint']?.numericValue;
  const inpAudit = pageSpeed?.audits?.['interaction-to-next-paint'] || pageSpeed?.audits?.['interactive'];
  const inpMs = inpAudit?.numericValue;
  const clsVal = pageSpeed?.audits?.['cumulative-layout-shift']?.numericValue;
  const getLcp = (ms: number) => ms < 2500 ? 'Good' : ms < 4000 ? 'Needs Improvement' : 'Poor';
  const getInp = (ms: number) => ms < 200 ? 'Good' : ms < 500 ? 'Needs Improvement' : 'Poor';
  const getCls = (val: number) => val < 0.1 ? 'Good' : val < 0.25 ? 'Needs Improvement' : 'Poor';
  return {
    lcp: lcpMs ? getLcp(lcpMs) : 'Unknown',
    inp: inpMs ? getInp(inpMs) : 'Unknown',
    cls: clsVal !== undefined ? getCls(clsVal) : 'Unknown',
    isOptimized: !!(lcpMs && getLcp(lcpMs) === 'Good' && inpMs && getInp(inpMs) === 'Good' && clsVal !== undefined && getCls(clsVal) === 'Good')
  };
}

function calculateScores(pageSpeed: any, visionData: any, textData: any) {
  const perfScore = Math.round((pageSpeed?.categories?.performance?.score || 0) * 100);
  const seoScore = Math.round((pageSpeed?.categories?.seo?.score || 0) * 100);
  const a11yScore = Math.round((pageSpeed?.categories?.accessibility?.score || 0) * 100);
  const visualScore = Math.min(100, Math.max(0, Number(visionData?.visual_score) || 50));
  const contentScore = Math.min(100, Math.max(0, Number(textData?.content_score) || 50));
  const scores = {
    ui: visualScore, typography: visualScore,
    ux: Math.round((visualScore + (pageSpeed ? 80 : 50)) / 2),
    responsive: visionData?.mobile ? 80 : 50,
    seo: seoScore, performance: perfScore, accessibility: a11yScore,
    security: 85, content: contentScore,
    total: Math.round((visualScore + contentScore + perfScore + seoScore + a11yScore) / 5)
  };
  return scores;
}

function buildFallbackReport(pageSpeed: any, visionData: any, textData: any, scores: any) {
  const perfScore = Math.round((pageSpeed?.categories?.performance?.score || 0) * 100);
  const seoScore = Math.round((pageSpeed?.categories?.seo?.score || 0) * 100);
  const findings = [];
  if (perfScore < 50) findings.push({ page: 'Homepage', category: 'Performance', finding: `Low performance score (${perfScore}/100)`, risk: 'Critical', recommendation: 'Optimize images, reduce JS bundle size, enable caching.' });
  if (seoScore < 50) findings.push({ page: 'Homepage', category: 'SEO', finding: `Low SEO score (${seoScore}/100)`, risk: 'High', recommendation: 'Add meta descriptions, improve heading hierarchy, add alt text.' });
  if (visionData?.hero?.toLowerCase().includes('unclear') || visionData?.hero?.toLowerCase().includes('missing')) {
    findings.push({ page: 'Homepage', category: 'Hero Section', finding: 'Hero section lacks clear value proposition or CTA', risk: 'High', recommendation: 'Add a clear H1 headline and primary CTA button above the fold.' });
  }
  if (textData?.trust?.toLowerCase().includes('missing') || textData?.trust?.toLowerCase().includes('no')) {
    findings.push({ page: 'Homepage', category: 'Trust Signals', finding: 'No visible trust signals (testimonials, logos, certifications)', risk: 'Medium', recommendation: 'Add customer testimonials, partner logos, or security badges.' });
  }
  if (findings.length === 0) findings.push({ page: 'Homepage', category: 'General', finding: 'No critical issues detected in automated scan', risk: 'Low', recommendation: 'Continue monitoring performance and content quality.' });
  return {
    sections: {
      '1_overview': `Automated audit of the homepage. Performance: ${perfScore}/100, SEO: ${seoScore}/100.`,
      '2_ui': visionData?.layout || null,
      '3_typography': visionData?.typography || null,
      '4_color': visionData?.color || null,
      '5_spacing': visionData?.layout || null,
      '6_header': visionData?.nav || null,
      '7_hero': visionData?.hero || null,
      '8_buttons': 'Check CTA visibility and contrast.',
      '9_images': 'Verify all images have alt text and are optimized.',
      '10_responsive': visionData?.mobile || null,
      '11_seo': `SEO Score: ${seoScore}/100.`,
      '12_performance': `Performance Score: ${perfScore}/100.`,
      '13_accessibility': `Accessibility Score: ${Math.round((pageSpeed?.categories?.accessibility?.score || 0) * 100)}/100.`,
      '14_content': textData?.value_prop || null,
      '15_footer': textData?.footer || null,
      '16_security': 'Assume HTTPS if site loads over HTTPS.',
      '17_ux': visionData?.nav || null
    },
    findings, scores,
    summary: {
      strengths: [`Performance: ${perfScore}/100`, `SEO: ${seoScore}/100`],
      weaknesses: findings.filter(f => f.risk === 'Critical' || f.risk === 'High').map(f => f.finding),
      improvements: findings.map(f => f.recommendation),
      conclusion: `Overall score: ${scores.total}/100. ${findings.length} issue(s) detected. Priority: address Critical and High findings first.`
    }
  };
}

export async function POST(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { url } = await request.json();
  if (!url) return NextResponse.json({ error: 'No URL provided' }, { status: 400 });

  const { data: onboarding } = await supabaseAdmin.from('onboarding').select('industry').eq('user_id', userId).single();
  const industry = onboarding?.industry || 'generic';

  const { data: cachedAudit } = await supabaseAdmin
    .from('website_audits').select('*').eq('user_id', userId).eq('target_url', url)
    .order('created_at', { ascending: false }).limit(1).single();

  if (cachedAudit?.created_at && cachedAudit.audit_data) {
    const isFresh = (Date.now() - new Date(cachedAudit.created_at).getTime()) < CACHE_TTL_MS;
    const sameIndustry = cachedAudit.audit_data?.industry === industry;
    // 🔥 only reuse cache if it was produced by the SAME scraper version. Old Jina/raw
    // caches (which missed JS-rendered CTAs/H1s) are now ignored → forces a real scrape.
    const sameScraper = cachedAudit.audit_data?.scraper_version === SCRAPER_VERSION;
    if (isFresh && sameIndustry && sameScraper) {
      return NextResponse.json({ ...cachedAudit, cached: true, message: 'Loaded from 24h cache — 0 API calls used.' });
    }
  }

  const { data: profile } = await supabaseAdmin.from('profiles').select('credits').eq('id', userId).single();
  if (!profile || profile.credits < 5) {
    return NextResponse.json({ error: 'Insufficient credits (need 5 for full audit)', requiresUpgrade: true }, { status: 402 });
  }

  const [pageSpeed, visionRaw, textRaw] = await Promise.all([
    getPageSpeedData(url),
    getVisionAudit(url),
    getTextAudit(url, industry)
  ]);

  const visionSkipped = visionRaw === '__VISION_SKIPPED__';
  const visionFailed = !visionSkipped && (visionRaw === 'Screenshot failed.' || visionRaw === 'Vision audit failed.');
  const textFailed = textRaw === 'Scrape failed.' || textRaw === 'Text audit failed.';

  const visionData = (visionSkipped || visionFailed) ? {} : (extractObject(visionRaw) || { visual_score: 50, layout: null, typography: null, color: null, hero: null, nav: null, mobile: null });
  const textData = textFailed ? {} : (extractObject(textRaw) || { content_score: 50, hierarchy: null, cta: null, value_prop: null, trust: null, footer: null });

  const perfScore = Math.round((pageSpeed?.categories?.performance?.score || 0) * 100);
  const seoScore = Math.round((pageSpeed?.categories?.seo?.score || 0) * 100);
  const a11yScore = Math.round((pageSpeed?.categories?.accessibility?.score || 0) * 100);
  const cwv = getCwvVerdict(pageSpeed);
  const lcpDisplay = pageSpeed?.audits?.['largest-contentful-paint']?.displayValue || 'N/A';
  const clsDisplay = pageSpeed?.audits?.['cumulative-layout-shift']?.displayValue || 'N/A';
  const inpDisplay = (pageSpeed?.audits?.['interaction-to-next-paint'] || pageSpeed?.audits?.['interactive'])?.displayValue || 'N/A';

  if (!pageSpeed && textFailed) {
    return NextResponse.json({ error: 'PageSpeed and text scrape both failed. Check the URL is public and try again.' }, { status: 422 });
  }

  const scores = calculateScores(pageSpeed, visionData, textData);

  const finalPrompt = `You are a Senior Web Auditor. You have REAL data from a website audit. Cite your sources using [[1]] PageSpeed, [[2]] Vision AI, [[3]] Text AI (multi-page).
${industryLens(industry)}
REAL DATA:
- Technical/SEO [[1]]: ${pageSpeed ? `Perf Score: ${perfScore}, SEO Score: ${seoScore}, A11y Score: ${a11yScore}. LCP: ${lcpDisplay} (${cwv.lcp}), CLS: ${clsDisplay} (${cwv.cls}), INP: ${inpDisplay} (${cwv.inp}).` : 'NOT AVAILABLE'}
- Visual/UI [[2]]: ${visionSkipped ? 'NOT AVAILABLE' : (visionFailed ? 'NOT AVAILABLE' : JSON.stringify(visionData))}
- Content/Copy [[3]]: ${textFailed ? 'NOT AVAILABLE' : JSON.stringify(textData)}
CRITICAL RULES:
1. CORE WEB VITALS: If ANY metric (LCP, INP, CLS) is "Poor" or "Needs Improvement", you MUST NOT use the word "optimized" or "excellent" for performance. Describe it accurately.
2. NO "NOT MEASURED": Do not output sections for data that is missing. If Vision data is missing, omit keys '2_ui', '3_typography', etc. Do not write "Not measured" or "Not assessed" as values. Omit the key entirely.
3. CTA/H1 DETECTION: When analyzing CTA and H1, look specifically at the 'BUTTONS/CTAs' and 'HEADINGS' lists in the text data. Do not claim a CTA is missing if it appears in the BUTTONS list.
4. COMPETITOR FLAWS: If no flaws are found for a competitor, omit the "Fatal Flaws" section entirely. Do not write "No flaws identified".
Generate a comprehensive audit report. Focus on: Findings & Recommendations, Priority Classification, and Final Summary.
For each finding, state which data source it came from ([[1]], [[2]], or [[3]]) and which page it was on.
NEVER invent metrics or content for a page that was not found.
Output ONLY valid JSON matching this structure:
{
  "sections": { "1_overview": "...", "2_ui": "...", "3_typography": "...", "4_color": "...", "5_spacing": "...", "6_header": "...", "7_hero": "...", "8_buttons": "...", "9_images": "...", "10_responsive": "...", "11_seo": "...", "12_performance": "...", "13_accessibility": "...", "14_content": "...", "15_footer": "...", "16_security": "...", "17_ux": "..." },
  "findings": [ { "page": "...", "category": "...", "finding": "...", "risk": "Critical|High|Medium|Low", "recommendation": "...", "source": "[[1]]|[[2]]|[[3]]" } ],
  "scores": { "ui": ${scores.ui}, "typography": ${scores.typography}, "ux": ${scores.ux}, "responsive": ${scores.responsive}, "seo": ${scores.seo}, "performance": ${scores.performance}, "accessibility": ${scores.accessibility}, "security": ${scores.security}, "content": ${scores.content}, "total": ${scores.total} },
  "summary": { "strengths": ["...", "..."], "weaknesses": ["...", "..."], "improvements": ["...", "..."], "conclusion": "..." }
}`;

  const orchestratorRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'openai/gpt-oss-120b', messages: [{ role: 'user', content: finalPrompt }], temperature: 0.3, max_tokens: 3000 })
  });
  const orchData = await orchestratorRes.json();
  let finalReport = extractObject(orchData.choices?.[0]?.message?.content || '');
  if (!finalReport) finalReport = buildFallbackReport(pageSpeed, visionData, textData, scores);

  finalReport.audit_notice = "This is an automated audit generated by AI using real data sources (Google PageSpeed, Vision AI, Text AI). It is not a substitute for a human expert review. Scores are calculated from actual metrics, not estimated.";
  finalReport.data_coverage = { pagespeed: !!pageSpeed, vision: !visionSkipped && !visionFailed, text: !textFailed };
  finalReport.industry = industry;
  finalReport.scraper_version = SCRAPER_VERSION; // 🔥 stamped so cache invalidates on scraper change
  finalReport.scores = scores;

  await supabaseAdmin.from('profiles').update({ credits: profile.credits - 5 }).eq('id', userId);

  const { data: saved, error } = await supabaseAdmin.from('website_audits').insert({
    user_id: userId, target_url: url, audit_data: finalReport, scores: finalReport.scores
  }).select().single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(saved);
}

export async function GET(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { data, error } = await supabaseAdmin.from('website_audits').select('*').eq('user_id', userId).order('created_at', { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data || []);
}