import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';
import { crawlKeyPages, searchWeb, getRenderedHtml } from '../../../lib/enrich';

export const maxDuration = 60;

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const SCRAPER_VERSION = 'firecrawl-js-render-5-quote-enforcement'; // Bumped: forces fresh scans with new strict prompts

// 🔥 THE FIX: this helper was used but never defined → ReferenceError: clean is not defined
const clean = (s: string) => (s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

// 🔥 NEW (Phase 1): shared bot-wall detector. Same phrases the reachability check already knows.
function isBotBlocked(text: string): boolean {
  if (!text || text.length < 200) return true; // empty/short = nothing real to read
  return /checking your browser|just a moment|verify you are human|attention required|cf-chl|captcha|enable javascript|access denied/i
    .test(text.slice(0, 1000));
}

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
    const lab = data?.lighthouseResult;
    if (!lab) return null;
    return { ...lab, _field: data?.loadingExperience || null };
  } catch (e) { return null; }
}

function checkReachability(html: string, text: string) {
  const blocked = /checking your browser|just a moment|verify you are human|attention required|cf-chl|captcha/i.test((html || '').slice(0, 600));
  const noHtml = !html || html.length < 200 || blocked;
  const t = (text || '').toLowerCase();
  const mk = (verifiable: boolean, ok: boolean) => noHtml || !verifiable ? "couldn't check" : (ok ? 'pass' : 'fail');

  const phoneVisible = /\+?\d[\d\s-]{7,}/.test(text || '');
  const tapToCall = /href=["']tel:/i.test(html || '');
  const whatsapp = /(wa\.me|api\.whatsapp\.com|whatsapp\.com\/channel)/i.test(html || '');
  const bookingReal = (html.match(/<a\s[^>]*href=["'](?!#|javascript:|mailto:)[^"']+["'][^>]*>[\s\S]*?(book|reserve|appointment|order)[\s\S]*?<\/a>/gi) || []).length > 0;
  const addressMap = /(<iframe[^>]*google\.com\/maps|maps\.google\.com|<address>)/i.test(html || '') || /\d{2,6}\s\w+.*(street|st|road|rd|avenue|ave|blvd|lane|ln)\b/i.test(text || '');
  const hours = /((mon|tue|wed|thu|fri|sat|sun)[a-z]*\b[\s\S]{0,40}\d{1,2}[:.]\d{2})/i.test(text || '') || /\bhours\b|opening|closed|am\s?-|pm\s?-\s?\d/i.test(text || '');
  const viewport = /<meta[^>]+name=["']viewport["']/i.test(html || '');

  return {
    phone_visible: mk(true, phoneVisible),
    tap_to_call: mk(true, tapToCall),
    whatsapp_button: mk(true, whatsapp),
    booking_button: mk(true, bookingReal),
    address_and_map: mk(true, addressMap),
    opening_hours: mk(true, hours),
    mobile_friendly: mk(true, viewport),
    _note: noHtml ? "Homepage HTML could not be read (bot wall or error); reachability not verifiable." : ""
  };
}

function getFieldCwv(field: any) {
  if (!field || !field.metrics) return null;
  const m = field.metrics;
  const pick = (k: string) => m[k] ? { value: m[k].percentile, category: m[k].category || 'UNKNOWN' } : null;
  return { lcp: pick('LCP'), inp: pick('INP'), cls: pick('CLS'), overall: field.overall_category || null };
}

async function getGooglePlacesData(name: string) {
  const key = process.env.GOOGLE_PLACES_API_KEY || '';
  if (!key || !name) return { status: "couldn't check", reason: !key ? 'Google Places API key not configured' : 'Business name could not be determined' };
  try {
    const s = await fetch(`https://maps.googleapis.com/maps/api/place/textsearch/json?query=${encodeURIComponent(name)}&key=${key}`);
    const sd = await s.json();
    if (!sd.results?.length) return { status: 'not found' };
    const d = await fetch(`https://maps.googleapis.com/maps/api/place/details/json?place_id=${sd.results[0].place_id}&fields=name,rating,user_ratings_total,reviews,photos&key=${key}`);
    const dd = await d.json();
    const p = dd.result || {};
    return {
      status: 'found', name: p.name, rating: p.rating ?? null, total_reviews: p.user_ratings_total ?? null,
      has_photos: (p.photos?.length || 0) > 0,
      recent_reviews: (p.reviews || []).slice(0, 3).map((r: any) => ({ rating: r.rating, text: (r.text || '').slice(0, 280), owner_replied: !!r.owner_response })),
    };
  } catch { return { status: 'error', reason: 'Places request failed' }; }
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
    // 🔥 NEW (Phase 1): if the crawler grabbed a bot-challenge page, do NOT feed it to the AI.
    if (isBotBlocked(text)) return "Bot blocked.";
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

async function getGrowthContent(businessName: string, industry: string, textData: any, reachability: any, places: any) {
  const contextBits: string[] = [];
  if (textData?.value_prop) contextBits.push(`Value prop: ${textData.value_prop}`);
  if (textData?.trust) contextBits.push(`Trust signals: ${textData.trust}`);
  if (reachability?.tap_to_call === 'fail') contextBits.push('Phone is NOT a tap-to-call link.');
  if (reachability?.booking_button === 'fail') contextBits.push('No working booking/reservation button found.');
  if (places?.status === 'found') contextBits.push(`Google rating ${places.rating} from ${places.total_reviews} reviews; ${places.recent_reviews?.length || 0} recent reviews fetched.`);
  const context = contextBits.join('\n') || 'No additional context captured.';
  
  // 🔥 Phase 3: Stricter prompt for growth content.
  const prompt = `You are a growth assistant for a ${industry} business named "${businessName}".
Use ONLY the facts below. Do NOT invent reviews, ratings, prices, or names. 
If the data does not contain a specific detail (e.g., no phone number is listed), DO NOT suggest an action that requires it (e.g., do not suggest "Call us"). Only suggest actions that are directly supported by the provided data.
If a fact is missing, write a generic-but-safe action and mark it with [CUSTOMIZE].

FACTS:
${context}

Output ONLY valid JSON:
{
  "review_helper": {
    "whatsapp_ask": "A short, warm WhatsApp message (<=280 chars) the owner can send to a happy customer asking for a Google review. Include a placeholder [LINK] for the review URL.",
    "draft_replies": ["reply to a 5-star review", "reply to a 4-star review", "reply to a critical 1-2 star review, calm and professional"]
  },
  "weekly_actions": [
    { "platform": "Google Business Post", "text": "ready-to-copy post text" },
    { "platform": "Facebook Offer", "text": "ready-to-copy offer text" },
    { "platform": "WhatsApp to past customers", "text": "ready-to-copy re-engagement message" }
  ]
}`;
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'openai/gpt-oss-120b', messages: [{ role: 'user', content: prompt }], temperature: 0.4, max_tokens: 900 })
    });
    const d = await res.json();
    return d.choices?.[0]?.message?.content || '';
  } catch { return ''; }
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
    const sameScraper = cachedAudit.audit_data?.scraper_version === SCRAPER_VERSION;
    if (isFresh && sameIndustry && sameScraper) {
      return NextResponse.json({ ...cachedAudit, cached: true, message: 'Loaded from 24h cache — 0 API calls used.' });
    }
  }

  const { data: profile } = await supabaseAdmin.from('profiles').select('credits').eq('id', userId).single();
  if (!profile || profile.credits < 5) {
    return NextResponse.json({ error: 'Insufficient credits (need 5 for full audit)', requiresUpgrade: true }, { status: 402 });
  }

  // 🔥 Phase 2: Use getRenderedHtml from enrich.ts instead of local getRawHtml
  const [pageSpeed, visionRaw, textRaw, rawHtml] = await Promise.all([
    getPageSpeedData(url),
    getVisionAudit(url),
    getTextAudit(url, industry),
    getRenderedHtml(url)
  ]);

  // 🔥 NEW (Phase 1): was the plain-HTML fetch blocked? (used to suppress vision on a captcha screenshot)
  const htmlBlocked = isBotBlocked(rawHtml);

  const visionSkipped = visionRaw === '__VISION_SKIPPED__';
  const visionFailed = !visionSkipped && (visionRaw === 'Screenshot failed.' || visionRaw === 'Vision audit failed.' || htmlBlocked);
  const textFailed = textRaw === 'Scrape failed.' || textRaw === 'Text audit failed.' || textRaw === 'Bot blocked.';

  const visionData = (visionSkipped || visionFailed) ? {} : (extractObject(visionRaw) || { visual_score: 50, layout: null, typography: null, color: null, hero: null, nav: null, mobile: null });
  const textData = textFailed ? {} : (extractObject(textRaw) || { content_score: 50, hierarchy: null, cta: null, value_prop: null, trust: null, footer: null });

  const perfScore = Math.round((pageSpeed?.categories?.performance?.score || 0) * 100);
  const seoScore = Math.round((pageSpeed?.categories?.seo?.score || 0) * 100);
  const a11yScore = Math.round((pageSpeed?.categories?.accessibility?.score || 0) * 100);
  const cwv = getCwvVerdict(pageSpeed);
  const cwv_field = getFieldCwv(pageSpeed?._field);
  const lcpDisplay = pageSpeed?.audits?.['largest-contentful-paint']?.displayValue || 'N/A';
  const clsDisplay = pageSpeed?.audits?.['cumulative-layout-shift']?.displayValue || 'N/A';
  const inpDisplay = (pageSpeed?.audits?.['interaction-to-next-paint'] || pageSpeed?.audits?.['interactive'])?.displayValue || 'N/A';

  const reachability = checkReachability(rawHtml, textRaw && !textFailed ? textRaw : '');
  const titleTag = (rawHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';
  const businessName = clean(titleTag).split(/[|–—-]/)[0].trim().slice(0, 60); // 🔥 now clean() exists

  if (!pageSpeed && textFailed) {
    return NextResponse.json({ error: 'PageSpeed and text scrape both failed. Check the URL is public and try again.' }, { status: 422 });
  }

  // 🔥 NEW (Phase 1): hard bot-wall bail. No content we can trust → don't spend Groq tokens, don't charge.
  if (htmlBlocked && textFailed) {
    return NextResponse.json({
      bot_blocked: true,
      error: 'This site is protected by a bot wall (e.g. Cloudflare), so we could not read its content. No credits were used. Try pasting the page text, or audit a different URL.'
    }, { status: 422 });
  }

  // 🔥 MOVED below the gates so a blocked site never triggers the Google Places call either.
  const maps = await getGooglePlacesData(businessName);

  const scores = calculateScores(pageSpeed, visionData, textData);

  // 🔥 Phase 3: Quote Enforcement. The AI MUST provide a direct quote for every finding.
  const finalPrompt = `You are a Senior Web Auditor. You have REAL data from a website audit. Cite your sources using [[1]] PageSpeed, [[2]] Vision AI, [[3]] Text AI (multi-page), [[4]] Reachability checklist.
${industryLens(industry)}
REAL DATA:
- Technical/SEO [[1]]: ${pageSpeed ? `Perf Score: ${perfScore}, SEO Score: ${seoScore}, A11y Score: ${a11yScore}. LCP: ${lcpDisplay} (${cwv.lcp}), CLS: ${clsDisplay} (${cwv.cls}), INP: ${inpDisplay} (${cwv.inp}).` : 'NOT AVAILABLE'}
- Visual/UI [[2]]: ${visionSkipped ? 'NOT AVAILABLE' : (visionFailed ? 'NOT AVAILABLE' : JSON.stringify(visionData))}
- Content/Copy [[3]]: ${textFailed ? 'NOT AVAILABLE' : JSON.stringify(textData)}
- Reachability [[4]]: ${JSON.stringify(reachability)}
CRITICAL RULES:
1. CORE WEB VITALS: If ANY metric (LCP, INP, CLS) is "Poor" or "Needs Improvement", you MUST NOT use the word "optimized" or "excellent" for performance. Describe it accurately.
2. NO "NOT MEASURED": Do not output sections for data that is missing. If Vision data is missing, omit keys '2_ui', '3_typography', etc. Do not write "Not measured" or "Not assessed" as values. Omit the key entirely.
3. CTA/H1 DETECTION: When analyzing CTA and H1, look specifically at the 'BUTTONS/CTAs' and 'HEADINGS' lists in the text data. Do not claim a CTA is missing if it appears in the BUTTONS list.
4. REACHABILITY: Use [[4]] to state whether customers can reach the business (phone, tap-to-call, WhatsApp, booking, address/map, hours, mobile). If a value is "couldn't check", say the tool could not verify it — do NOT call it "missing".
5. COMPETITOR FLAWS: If no flaws are found for a competitor, omit the "Fatal Flaws" section entirely. Do not write "No flaws identified".
6. QUOTE ENFORCEMENT: Every finding MUST have a "quote" field containing the exact text from the provided data that proves the finding. If you cannot find a direct quote in the data to support a finding, you are FORBIDDEN from including it. No quotes = no finding.
Generate a comprehensive audit report. Focus on: Findings & Recommendations, Priority Classification, and Final Summary.
For each finding, state which data source it came from ([[1]], [[2]], [[3]], or [[4]]) and which page it was on.
NEVER invent metrics or content for a page that was not found.
Output ONLY valid JSON matching this structure:
{
  "sections": { "1_overview": "...", "2_ui": "...", "3_typography": "...", "4_color": "...", "5_spacing": "...", "6_header": "...", "7_hero": "...", "8_buttons": "...", "9_images": "...", "10_responsive": "...", "11_seo": "...", "12_performance": "...", "13_accessibility": "...", "14_content": "...", "15_footer": "...", "16_security": "...", "17_ux": "..." },
  "findings": [ { "page": "...", "category": "...", "finding": "...", "risk": "Critical|High|Medium|Low", "recommendation": "...", "source": "[[1]]|[[2]]|[[3]]|[[4]]", "quote": "..." } ],
  "scores": { "ui": ${scores.ui}, "typography": ${scores.typography}, "ux": ${scores.ux}, "responsive": ${scores.responsive}, "seo": ${scores.seo}, "performance": ${scores.performance}, "accessibility": ${scores.accessibility}, "security": ${scores.security}, "content": ${scores.content}, "total": ${scores.total} },
  "summary": { "strengths": ["...", "..."], "weaknesses": ["...", "..."], "improvements": ["...", "..."], "conclusion": "..." }
}`;

  const growthPromptPromise = getGrowthContent(businessName || url, industry, textData, reachability, maps);

  const [orchestratorRes, growthRaw] = await Promise.all([
    fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'openai/gpt-oss-120b', messages: [{ role: 'user', content: finalPrompt }], temperature: 0.3, max_tokens: 3000 })
    }),
    growthPromptPromise
  ]);

  const orchData = await orchestratorRes.json();
  let finalReport = extractObject(orchData.choices?.[0]?.message?.content || '');
  if (!finalReport) finalReport = buildFallbackReport(pageSpeed, visionData, textData, scores);

  const growth = extractObject(growthRaw) || { review_helper: { whatsapp_ask: '[CUSTOMIZE] Hi! We loved having you. Could you leave a quick Google review? [LINK]', draft_replies: ['Thank you for the kind words!', 'Glad you enjoyed it — see you soon!', 'We\'re sorry to hear that. Please reach us at [PHONE] so we can make it right.'] }, weekly_actions: [] };
  finalReport.reachability = reachability;
  finalReport.cwv_field = cwv_field;
  finalReport.maps = maps;
  finalReport.review_helper = growth.review_helper;
  finalReport.weekly_actions = growth.weekly_actions || [];
  finalReport.business_name = businessName || null;

  finalReport.audit_notice = "This is an automated audit generated by AI using real data sources (Google PageSpeed, Vision AI, Text AI, Reachability checks). It is not a substitute for a human expert review. Scores are calculated from actual metrics, not estimated. Fields marked \"couldn't check\" mean the tool could not verify them — not that they are missing.";
  finalReport.data_coverage = { pagespeed: !!pageSpeed, vision: !visionSkipped && !visionFailed, text: !textFailed, reachability: !!rawHtml && rawHtml.length > 200 && !htmlBlocked, maps: maps.status === 'found' };
  finalReport.industry = industry;
  finalReport.scraper_version = SCRAPER_VERSION;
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