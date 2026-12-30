import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';
import { scrapePageDetailed } from '../../../lib/enrich';

export const maxDuration = 60;

const ENGINE_VERSION = 'v26-dynamic-scoring';
const PSI = (u: string) => `https://pagespeed.web.dev/analysis?url=${encodeURIComponent(u)}`;
const CTA_RE = /\b(book|call|contact|appointment|whatsapp|buy|sign ?up|get started|start|schedule|reserve|order|quote|estimate|request)\b/i;
const SCAN_LIMIT = 3;
const SCAN_WINDOW_MS = 60 * 60 * 1000;
const BOT_CHALLENGE = /checking your browser|just a moment|verify you are human|attention required|access denied|enable javascript and cookies|captcha|cf-chl|_cf_chl|are you a robot/i;
const CURRENT_YEAR = 2026;

// --- UTILS ---
const clean = (s: string) => (s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const normUrl = (u: string) => (u || '').trim().replace(/\/$/, '');
const isBlockedLocal = (s: string) => BOT_CHALLENGE.test((s || '').slice(0, 600));
const decodeEntities = (s: string) => (s || '')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
  .replace(/&rsquo;/g, "'").replace(/&lsquo;/g, "'").replace(/&ldquo;/g, '"').replace(/&rdquo;/g, '"')
  .replace(/\s+/g, ' ').trim();

// --- HTML PARSERS ---
function anchors(html: string): { text: string; href: string }[] {
  const out: { text: string; href: string }[] = [];
  (html.match(/<a\s[^>]*>[\s\S]*?<\/a>/gi) || []).forEach(tag => {
    const href = (tag.match(/href=["']([^"']*)["']/i) || [])[1] || '';
    const text = clean(tag.replace(/<[^>]+>/g, ' '));
    out.push({ text, href });
  });
  return out;
}

function detectCtas(html: string, markdown: string): string[] {
  const found = new Set<string>();
  anchors(html).forEach(a => { if (a.text && a.text.length <= 50 && CTA_RE.test(a.text)) found.add(a.text); });
  (html.match(/<button[^>]*>([\s\S]*?)<\/button>/gi) || []).forEach(m => { const t = clean(m); if (t && t.length <= 50) found.add(t); });
  (markdown.match(/\[([^\]\n]{2,60})\]\([^)]+\)/g) || []).forEach(m => { const t = m.replace(/^\[/, '').replace(/\]\(.*$/, '').trim(); if (t && CTA_RE.test(t)) found.add(t); });
  return [...found].slice(0, 6);
}

function detectH1(html: string, markdown: string): string {
  const h = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i); if (h) { const t = clean(h[1]); if (t) return t; }
  const md = markdown.match(/^#{1,3}\s+(.+)$/m); if (md) return md[1].trim();
  return '';
}

function detectMetaDesc(html: string, metadata: { description: string }): string {
  if (metadata.description && metadata.description.length > 10) return metadata.description;
  const d = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
            html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i) ||
            html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i);
  return d ? d[1].trim().slice(0, 240) : '';
}

function navLinks(html: string, markdown: string): string[] {
  const block = html.match(/<nav[^>]*>([\s\S]*?)<\/nav>/i) || html.match(/<header[^>]*>([\s\S]*?)<\/header>/i);
  let links: string[] = [];
  if (block) links = (block[1].match(/<a[^>]*>([\s\S]*?)<\/a>/gi) || []).map(a => clean(a)).filter(t => t && t.length <= 30);
  return [...new Set(links)].slice(0, 10);
}

function footerInfo(html: string, pageText: string): { elementPresent: boolean; textHasFooter: boolean; links: string[] } {
  const block = html.match(/<footer[^>]*>([\s\S]*?)<\/footer>/i);
  const links = block ? [...new Set((block[1].match(/<a[^>]*>([\s\S]*?)<\/a>/gi) || []).map(a => clean(a)).filter(Boolean))] : [];
  const end = (pageText || '').slice(-1500).toLowerCase();
  const textHasFooter = /©|copyright|privacy|terms of service|terms &|contact us|follow us|all rights reserved/.test(end);
  return { elementPresent: !!block, textHasFooter, links };
}

const ALT_NOISE = /^(image not found|logo|banner|icon|placeholder|untitled|the image|img)$/i;
function brandFrom(title: string, h1: string, nav: string[]): string {
  const fromTitle = (title || '').split(/[|–—-]/)[0].replace(/\s+/g, ' ').trim();
  if (fromTitle && fromTitle.length >= 3 && fromTitle.length <= 50 && !ALT_NOISE.test(fromTitle)) return fromTitle;
  if (h1 && h1.length >= 3 && h1.length <= 50 && !ALT_NOISE.test(h1)) return h1;
  const navName = nav.find(n => n.length >= 3 && n.length <= 30 && !ALT_NOISE.test(n) && !/^(home|about|contact|services|pricing|blog)$/i.test(n));
  return navName || '';
}

function topicFrom(nav: string[], text: string): string {
  const navTopic = nav.find(n => /(travel|food|tech|fitness|adventure|lifestyle|budget|trek|guide|stories|recipes|hotel|resort|university|college|school|institute) (blog|site|guide|magazine|in|hotel|resort)/i.test(n));
  if (navTopic) return navTopic;
  const m = text.match(/([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+(Travel|Food|Tech|Fitness|Adventure|Lifestyle|Hotel|Resort|University|College|School|Institute)/i);
  if (m) return `${m[1]} ${m[2]}`;
  return '';
}

// --- DYNAMIC TYPE DETECTION ENGINE ---
type SiteType = 'hotel' | 'clinic' | 'restaurant' | 'shop' | 'blog' | 'service' | 'portfolio' | 'education' | 'other';
const VALID_TYPES: SiteType[] = ['hotel', 'clinic', 'restaurant', 'shop', 'blog', 'service', 'portfolio', 'education', 'other'];

// Clusters: Groups of words that define a business type.
// We don't just look for one word; we look for the presence of the cluster.
const CLUSTERS: Record<string, string[]> = {
  hotel: ['hotel', 'resort', 'suite', 'booking', 'reservation', 'check-in', 'check-out', 'guest', 'room'],
  restaurant: ['restaurant', 'cafe', 'cuisine', 'chef', 'dining', 'food', 'drink', 'menu', 'table'],
  clinic: ['clinic', 'doctor', 'dentist', 'medical', 'health', 'patient', 'appointment', 'therapy', 'hospital'],
  shop: ['cart', 'checkout', 'shipping', 'product', 'buy', 'store', 'ecommerce', 'add to cart'],
  blog: ['blog', 'post', 'article', 'author', 'subscribe', 'newsletter', 'read more', 'stories'],
  portfolio: ['portfolio', 'project', 'case study', 'hire me', 'freelance', 'designer', 'developer', 'work'],
  education: ['university', 'college', 'school', 'admissions', 'faculty', 'student', 'course', 'degree', 'campus', 'academy']
};

function detectSiteType(url: string, title: string, meta: string, h1: string, body: string): { type: SiteType; confidence: number } {
  const domain = url.toLowerCase();
  const headerText = `${title} ${meta} ${h1}`.toLowerCase();
  const bodyText = body.toLowerCase();

  // 1. Domain Heuristics (Highest Confidence)
  if (domain.includes('.edu') || domain.includes('.ac.')) return { type: 'education', confidence: 0.95 };
  if (domain.includes('.gov')) return { type: 'service', confidence: 0.95 };
  if (/^shop\.|^store\./i.test(domain.replace(/^https?:\/\//, ''))) return { type: 'shop', confidence: 0.9 };

  // 2. Metadata Strong Signals (High Confidence)
  if (/university|college|school|academy/i.test(headerText)) return { type: 'education', confidence: 0.9 };
  if (/hotel|resort|lodge/i.test(headerText)) return { type: 'hotel', confidence: 0.9 };
  if (/clinic|medical|health|dentist/i.test(headerText)) return { type: 'clinic', confidence: 0.9 };
  if (/restaurant|cafe|dining|cuisine/i.test(headerText)) return { type: 'restaurant', confidence: 0.9 };

  // 3. Contextual Clustering (Medium Confidence)
  // We score each cluster based on word frequency, weighting the header 3x higher than the body.
  let scores: Record<string, number> = {};
  for (const [type, words] of Object.entries(CLUSTERS)) {
    let score = 0;
    for (const word of words) {
      const headerMatches = (headerText.match(new RegExp(`\\b${word}\\b`, 'g')) || []).length;
      const bodyMatches = (bodyText.match(new RegExp(`\\b${word}\\b`, 'g')) || []).length;
      score += (headerMatches * 3) + bodyMatches;
    }
    scores[type] = score;
  }

  // Sort by score
  const sorted = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const topType = sorted[0][0];
  const topScore = sorted[0][1];
  const secondScore = sorted[1][1];

  // Require a minimum threshold (at least 2 distinct signals) and a clear margin over the runner-up
  if (topScore >= 4 && topScore > secondScore + 1) {
    return { type: topType as SiteType, confidence: 0.8 };
  }

  return { type: 'other', confidence: 0.5 };
}

// --- PAGE SPEED ---
async function getLivePageSpeed(url: string) {
  try {
    const key = process.env.PAGESPEED_API_KEY || '';
    const res = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(url)}&strategy=mobile&category=performance&category=seo&category=accessibility${key ? `&key=${key}` : ''}`);
    if (!res.ok) return null;
    const d = await res.json();
    const a = d?.lighthouseResult?.audits || {};
    const le = d?.loadingExperience?.metrics || {};
    return {
      lab: { inp: a['interaction-to-next-paint']?.numericValue, lcp: a['largest-contentful-paint']?.numericValue, cls: a['cumulative-layout-shift']?.numericValue },
      field: {
        inp: { value: le['INP']?.percentile ?? null, category: le['INP']?.category || '' },
        lcp: { value: le['LCP']?.percentile ?? null, category: le['LCP']?.category || '' },
        cls: { value: le['CLS']?.percentile ?? null, category: le['CLS']?.category || '' },
      },
    };
  } catch { return null; }
}

// --- TEXT HELPERS ---
function stripLeak(s: string): string { return (s || '').replace(/^(ACTION|BEFORE|AFTER|COPY_READY)\s*:\s*/i, '').replace(/```/g, '').trim(); }
function cap(s: string, max: number): string {
  const t = stripLeak(s); if (!t) return '';
  if (t.length <= max) return t;
  const cut = t.slice(0, max); const last = Math.max(cut.lastIndexOf('.'), cut.lastIndexOf('!'), cut.lastIndexOf('?'));
  return last > 40 ? cut.slice(0, last + 1) : cut.replace(/\s+\S*$/, '') + '…';
}
function isInstructionOnly(s: string): boolean {
  if (!s) return true;
  return /^\[?add\b/i.test(s) || /^\[?include\b/i.test(s) || /^\[?create\b/i.test(s) || s.startsWith('[Add') || s.startsWith('[Include');
}
function titleIsVague(title: string): boolean {
  const t = (title || '').trim();
  if (!t) return true;
  if (t.length < 15) return true;
  if (/(^|\W)(namaste|hello|hi|welcome|home|untitled|index of)(\W|$)/i.test(t)) return true;
  return false;
}

// --- ANALYZER ---
type Prob = { theme: string; title: string; source: string; evidence: string; before: string; after: string; copy: string; strategy: string; psUrl?: string; severity: number };

function analyze(opts: { html: string; markdown: string; metadata: { title: string; description: string }; ps: any; productUrl: string; userChoice: SiteType | null }) {
  const { html, markdown, metadata, ps, productUrl, userChoice } = opts;
  
  const title = decodeEntities(metadata.title || clean((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '') || clean((markdown.match(/^Title:\s*(.+)$/m) || [])[1] || ''));
  const metaDesc = decodeEntities(detectMetaDesc(html, metadata));
  const h1 = decodeEntities(detectH1(html, markdown));

  const ctas = detectCtas(html, markdown);
  const readableText = markdown || clean(html);
  const nav = navLinks(html, markdown);
  const footer = footerInfo(html, readableText);
  
  // 🔥 DYNAMIC DETECTION
  const detected = detectSiteType(productUrl, title, metaDesc, h1, readableText);
  const siteType: SiteType = userChoice || (detected.confidence > 0.7 ? detected.type : 'other');
  
  const brand = brandFrom(title, h1, nav);
  const topic = topicFrom(nav, readableText);
  const metaVerifiable = !!html;

  const low = readableText.toLowerCase();
  const hasContactForm = /get in touch|send your message|contact us|contact form|email us|book now|reserve|request a quote/i.test(low);
  const hasEmail = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(readableText);
  const hasPhone = /tel:|call us|whatsapp|\+?\d[\d\s-]{7,}/i.test(readableText);

  const probs: Prob[] = [];

  // 1. UNIVERSAL CHECKS (Apply to all types)
  if (productUrl && productUrl.startsWith('http://')) probs.push({ theme: 'Security', title: 'Move the site to https', source: 'Live check',
    evidence: 'The page is served over http, not https.', before: 'Browsers show a "Not secure" warning, which scares visitors and hurts rankings.',
    after: 'Ask your developer to enable an SSL certificate so the site loads over https.', copy: '', strategy: 'Serve the site over https.', severity: 3 });

  if (titleIsVague(title)) probs.push({ theme: 'SEO', title: 'Make your page title describe the site', source: 'Live SEO check',
    evidence: `Page title reads "${title || '(none)'}" — too short or generic for search engines.`,
    before: 'Visitors and Google see a title that does not say what the site is, so fewer people click through.',
    after: 'Rewrite the page title so it names the site and what it offers.',
    copy: cap(`${brand || '[your site name]'} | ${topic || '[what you offer]'}`, 100),
    strategy: 'Write a page title that names the site and its topic.', severity: 3 });

  if (!metaDesc && metaVerifiable) probs.push({ theme: 'SEO', title: 'Add a meta description', source: 'Live SEO check',
    evidence: 'No meta description found in the page metadata or HTML head.',
    before: 'Search results show a random snippet instead of a clear one-line pitch, which lowers clicks.',
    after: 'Add a 1–2 sentence meta description that says what the site offers.',
    copy: cap(`${brand || '[your site name]'} — ${topic || '[what you offer]'}`, 158),
    strategy: 'Add a one-line meta description so Google shows a clear pitch.', severity: 2 });
  else if (metaDesc && metaDesc.length > 160) probs.push({ theme: 'SEO', title: 'Shorten your meta description', source: 'Live SEO check',
    evidence: `Meta description is ${metaDesc.length} characters; Google cuts it off around 160.`,
    before: 'The part past 160 characters is hidden in search results.', after: 'Trim the meta description to about 150–160 characters.',
    copy: cap(metaDesc.slice(0, 155) + '…', 158), strategy: 'Keep the meta description under 160 characters.', severity: 1 });

  if (!h1) probs.push({ theme: 'SEO', title: 'Add a clear main heading (H1)', source: 'Live page scan',
    evidence: 'No main H1 heading found in the rendered page or markdown.',
    before: "Without a clear H1, readers and search engines miss the page's main topic.",
    after: 'Add one short H1 at the top that states what the page is about.',
    copy: '[Add a one-line heading describing this page]', strategy: 'Give the page one clear main heading.', severity: 2 });

  const imgs = html.match(/<img\s[^>]*>/gi) || [];
  const badAlt = imgs.filter(i => { const alt = (i.match(/alt=["']([^"']*)["']/i) || [])[1] || ''; return !alt.trim() || /image not found|placeholder|untitled/i.test(alt); }).length;
  if (badAlt > 0) probs.push({ theme: 'Accessibility', title: 'Fix missing or broken image descriptions', source: 'Live check',
    evidence: `${badAlt} image${badAlt > 1 ? 's' : ''} have empty alt text or alt "Image not found".`,
    before: 'Screen readers and search engines cannot tell what those images show.',
    after: 'Add a short, real description to each image, or fix the broken image files.', copy: '', strategy: 'Give every image a real alt description.', severity: 2 });

  const hashLinks = anchors(html).filter(a => a.href === '#' || a.href === '').length;
  if (hashLinks > 0) probs.push({ theme: 'Links', title: 'Fix links that go nowhere', source: 'Live check',
    evidence: `${hashLinks} link${hashLinks > 1 ? 's' : ''} point to "#" (dead links).`,
    before: 'Visitors click and nothing happens, which looks broken and loses trust.',
    after: 'Point those links to the real page, or remove them until the page exists.', copy: '', strategy: 'Make every link go somewhere real.', severity: 2 });

  const adminLinks = anchors(html).filter(a => /(wp-admin|\?p=|&p=|edit=|preview=|\/admin\/)/i.test(a.href)).length;
  if (adminLinks > 0) probs.push({ theme: 'Links', title: 'Remove leftover admin links', source: 'Live check',
    evidence: `${adminLinks} link${adminLinks > 1 ? 's' : ''} still contain admin/edit parameters.`,
    before: 'Visitors can land on admin-style URLs or see broken social links.', after: 'Replace those links with the clean public URLs.', copy: '', strategy: 'Clean up links that still carry admin parameters.', severity: 1 });

  const TYPOS: [string, string][] = [['Right Reserved', 'All Rights Reserved'], ['Recieve', 'Receive'], ['Seperate', 'Separate'], ['occured', 'occurred'], ['accomodation', 'accommodation'], ['resturant', 'restaurant']];
  const typoHit = TYPOS.find(([bad]) => readableText.includes(bad));
  if (typoHit) probs.push({ theme: 'Content', title: 'Fix a spelling mistake', source: 'Live check',
    evidence: `Found "${typoHit[0]}" — should be "${typoHit[1]}".`, before: 'A visible typo on the page makes the business look careless.',
    after: `Correct "${typoHit[0]}" to "${typoHit[1]}".`, copy: typoHit[1], strategy: 'Fix the typo so the page reads professionally.', severity: 1 });

  if (!hasContactForm && !hasEmail && !hasPhone) probs.push({ theme: 'Contact', title: 'Add contact details', source: 'Live page scan',
    evidence: 'No phone, email or contact form found on the page.', before: 'Visitors who want to reach you have no way to do it, so you lose leads.',
    after: 'Add a phone number, an email address, or a short contact form.', copy: '[Add your phone and email here]', strategy: 'Make it easy for visitors to reach you.', severity: 2 });

  // 2. PERFORMANCE (Lab + Field)
  if (ps) {
    const lab = ps.lab || {}; const field = ps.field || {};
    const fmtSec = (ms: number) => (ms / 1000).toFixed(1);
    const fmtCls = (v: number) => v.toFixed(2);
    type M = { key: string; label: string; labVal: string | null; labPoor: boolean; fieldVal: string | null; fieldPoor: boolean };
    const metrics: M[] = [];
    if (lab.cls != null || field.cls?.value != null) metrics.push({ key: 'cls', label: 'Layout shifts (CLS)', labVal: lab.cls != null ? fmtCls(lab.cls) : null, labPoor: lab.cls != null && lab.cls > 0.25, fieldVal: field.cls?.value != null && field.cls.category !== 'UNKNOWN' ? fmtCls(field.cls.value) : null, fieldPoor: field.cls?.category === 'POOR' });
    if (lab.lcp != null || field.lcp?.value != null) metrics.push({ key: 'lcp', label: 'Main content load (LCP)', labVal: lab.lcp != null ? fmtSec(lab.lcp) + 's' : null, labPoor: lab.lcp != null && lab.lcp > 4000, fieldVal: field.lcp?.value != null && field.lcp.category !== 'UNKNOWN' ? fmtSec(field.lcp.value) + 's' : null, fieldPoor: field.lcp?.category === 'POOR' });
    if (lab.inp != null || field.inp?.value != null) metrics.push({ key: 'inp', label: 'Tap response (INP)', labVal: lab.inp != null ? fmtSec(lab.inp) + 's' : null, labPoor: lab.inp != null && lab.inp > 500, fieldVal: field.inp?.value != null && field.inp.category !== 'UNKNOWN' ? fmtSec(field.inp.value) + 's' : null, fieldPoor: field.inp?.category === 'POOR' });
    const failing = metrics.filter(m => m.labPoor || m.fieldPoor);
    if (failing.length) {
      const keys = failing.map(m => m.key);
      let t2 = 'Improve Core Web Vitals';
      if (keys.length === 1) { if (keys[0] === 'cls') t2 = 'Stop your page jumping around while it loads'; else if (keys[0] === 'lcp') t2 = 'Make your main content load faster'; else if (keys[0] === 'inp') t2 = 'Make buttons respond faster'; }
      let before = '', after = '', strategy = '';
      if (keys.length === 1 && keys[0] === 'cls') { before = 'Parts of your page jump around while it loads, so visitors mis-tap or lose their place.'; after = 'Ask your developer to set fixed sizes for images, ads and fonts so the layout stops shifting.'; strategy = 'Set fixed sizes for images, ads and fonts so the layout stops jumping.'; }
      else if (keys.length === 1 && keys[0] === 'lcp') { before = 'The main content takes too long to appear, so visitors bounce before they see it.'; after = 'Ask your developer to load the main content and images faster so visitors see the page sooner.'; strategy = 'Load the main content faster so visitors see it sooner.'; }
      else if (keys.length === 1 && keys[0] === 'inp') { before = 'Visitors on phones feel the page lag when they tap, so some leave before they act.'; after = 'Your page reacts slowly when visitors tap buttons on a phone. Ask your developer to reduce heavy scripts and slow images so taps respond faster.'; strategy = 'Cut heavy scripts so taps respond quickly on phones.'; }
      else { before = 'The page is slow to load and react on phones, so some visitors leave.'; after = 'Ask your developer to reduce heavy scripts, slow images and layout jumps.'; strategy = 'Make the page load and respond faster on mobile.'; }
      const frags = failing.map(m => { const parts: string[] = []; if (m.labVal != null) parts.push(`Google lab test: ${m.labVal}`); if (m.fieldVal != null) parts.push(`real visitors (last 28 days): ${m.fieldVal}`); else if (m.labVal != null) parts.push('real-visitor data not available'); return `${m.label} — ${parts.join(', ')}`; });
      probs.push({ theme: 'Performance', title: t2, source: 'Live speed test', evidence: frags.join('; ').trim(), before, after, copy: '', psUrl: PSI(productUrl), strategy, severity: 3 });
    }
  }

  // 3. DYNAMIC TYPE-SPECIFIC CHECKS
  if (siteType === 'shop') {
    if (!/add to cart|buy now/i.test(low)) probs.push({ theme: 'CTA', title: 'Make "Add to cart" obvious', source: 'Live page scan', evidence: 'No clear add-to-cart button found on product pages.', before: "Shoppers can't see how to buy, so they leave.", after: 'Put a clear "Add to cart" button on product pages.', copy: '[Add an "Add to cart" button]', strategy: 'Make the buy step obvious on product pages.', severity: 3 });
    if (!/shipping|delivery|free ship/i.test(low)) probs.push({ theme: 'Trust', title: 'Show shipping before checkout', source: 'Live page scan', evidence: 'No shipping info found.', before: 'Hidden shipping costs cause cart abandonment.', after: 'Show shipping cost or a free-shipping threshold early.', copy: '[Add your real shipping policy]', strategy: 'Show shipping cost early.', severity: 2 });
  } 
  else if (siteType === 'hotel') {
    const bookAnchor = anchors(html).find(a => /book|reserve/i.test(a.text));
    if (!bookAnchor) probs.push({ theme: 'CTA', title: 'Add a booking button', source: 'Live page scan', evidence: 'No "Book" or "Reserve" button found on the page.', before: 'Guests who want to book have no clear button to start.', after: 'Add a visible "Book Now" button near the top that opens your booking page.', copy: '[Add a "Book Now" button linking to your booking page]', strategy: 'Give guests one obvious button to start booking.', severity: 3 });
    else if (bookAnchor.href === '#' || bookAnchor.href === '') probs.push({ theme: 'Links', title: 'Make the booking button work', source: 'Live check', evidence: `The "${bookAnchor.text}" button links to "#" (it does nothing).`, before: 'Guests tap Book and nothing happens, so they leave.', after: 'Point the booking button to your real booking page or widget.', copy: '', strategy: 'Link the booking button to a working booking page.', severity: 3 });
    const hasRooms = /room|suite|view all rooms/i.test(low);
    const hasRates = /\$\d|npr|usd|from \$|from \d|per night|\/night|price/i.test(low);
    if (hasRooms && !hasRates) probs.push({ theme: 'Trust', title: 'Show room rates', source: 'Live page scan', evidence: 'Room types are listed but no prices or "from" rates are visible.', before: 'Guests cannot compare or decide without a price, so they go to a booking site.', after: 'Show a "from" price or rate per night next to each room type.', copy: '[Add your real "from" rate per room type]', strategy: 'Display room rates so guests can decide.', severity: 2 });
  } 
  else if (siteType === 'restaurant') {
    if (!/menu|food|cuisine|dining/i.test(low)) probs.push({ theme: 'Content', title: 'Show your menu or food offerings', source: 'Live page scan', evidence: 'No clear menu or food description found.', before: 'Visitors want to see what you serve before they visit.', after: 'Add a link to your menu or describe your signature dishes.', copy: '[Add a link to your menu]', strategy: 'Make your food offerings visible.', severity: 2 });
    if (!/reservation|book a table|contact/i.test(low)) probs.push({ theme: 'CTA', title: 'Add a reservation or contact method', source: 'Live page scan', evidence: 'No way to book a table or contact the restaurant found.', before: 'Visitors cannot easily reserve a spot.', after: 'Add a "Book a Table" button or a clear phone number.', copy: '[Add a "Book a Table" button]', strategy: 'Make it easy to reserve a table.', severity: 3 });
  }
  else if (siteType === 'clinic') {
    if (!/appointment|book|call/i.test(low)) probs.push({ theme: 'CTA', title: 'Add an appointment booking method', source: 'Live page scan', evidence: 'No clear way to book an appointment found.', before: 'Patients cannot easily schedule a visit.', after: 'Add a "Book Appointment" button or a clear phone number.', copy: '[Add a "Book Appointment" button]', strategy: 'Make it easy to book an appointment.', severity: 3 });
    if (!/doctor|staff|team|specialist/i.test(low)) probs.push({ theme: 'Trust', title: 'Show your medical staff', source: 'Live page scan', evidence: 'No doctor or staff profiles found.', before: 'Patients want to know who will treat them.', after: 'Add a section introducing your doctors and their qualifications.', copy: '[Add a "Meet Our Team" section]', strategy: 'Build trust by showing your staff.', severity: 2 });
  }
  else if (siteType === 'education') {
    if (!/admissions|apply|enroll/i.test(low)) probs.push({ theme: 'CTA', title: 'Add an admissions or application link', source: 'Live page scan', evidence: 'No clear admissions or application path found.', before: 'Prospective students cannot easily apply.', after: 'Add a prominent "Apply Now" or "Admissions" button.', copy: '[Add an "Apply Now" button]', strategy: 'Make the application process clear.', severity: 3 });
    if (!/program|course|degree|faculty/i.test(low)) probs.push({ theme: 'Content', title: 'List your programs or courses', source: 'Live page scan', evidence: 'No academic programs or courses listed.', before: 'Students cannot see what you offer.', after: 'Add a section listing your degrees, courses, or faculties.', copy: '[Add a "Programs" section]', strategy: 'Showcase your academic offerings.', severity: 2 });
  }
  else if (siteType === 'blog' || siteType === 'portfolio') {
    if (!hasContactForm) probs.push({ theme: 'Contact', title: 'Add a clear contact path', source: 'Live page scan', evidence: 'No contact or "work with me" link found.', before: 'Readers who want to reach you have no obvious way to do it.', after: 'Add a visible "Contact" or "Work with me" link in the menu and footer.', copy: '[Add a contact or work-with-me link here]', strategy: 'Make it easy for readers to reach you.', severity: 2 });
  }

  const top = probs.sort((a, b) => b.severity - a.severity).slice(0, 3);
  const fixes = top.map(p => ({
    theme: p.theme, title: p.title, sources: [p.source], confidence: 1, evidence: [p.evidence],
    action: p.strategy, before: cap(p.before, 150), after: cap(p.after, 160),
    copy_ready: isInstructionOnly(p.copy) ? '' : cap(p.copy, 100),
    psUrl: p.psUrl || '', data_source: 'live-only', site_type: siteType,
  }));

  return { fixes, siteType, detection: detected, footerStatus: (footer.elementPresent || footer.textHasFooter) ? 'yes' : 'no', debug: { titleRead: title || '(none)', metaRead: metaDesc || '(none)', h1Read: h1 || '(none)', brand, topic, ctas, nav, siteType, userChoice: userChoice || null, detectedType: detected.type, detectedConfidence: detected.confidence } };
}

// --- API ROUTES ---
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
  const pastedText: string = (body.pastedText || '').trim();
  const rawChoice = (body.businessType || '').trim();
  const userChoice: SiteType | null = VALID_TYPES.includes(rawChoice as SiteType) ? (rawChoice as SiteType) : null;

  if (pastedText) {
    if (isBlockedLocal(pastedText)) return NextResponse.json({ engine_version: ENGINE_VERSION, fixes: [], read_failed: true, blocked: true, message: "That pasted text looks like a bot-verification page, not your homepage. Paste the visible text of your real homepage instead.", generated_at: new Date().toISOString(), debug: { status: 'blocked', reader: 'paste', error: 'bot-challenge', footerStatus: 'could not check' } });
    const { fixes, siteType, debug } = analyze({ html: '', markdown: pastedText, metadata: { title: '', description: '' }, ps: null, productUrl: '', userChoice });
    const plan = { engine_version: ENGINE_VERSION, fixes, site_type: siteType, generated_at: new Date().toISOString(), live_data: true, mode: 'pasted', message: fixes.length === 0 ? 'No critical issues found in the text you pasted.' : undefined, debug: { status: 'ok', reader: 'paste', error: null, ...debug } };
    await supabaseAdmin.from('growth_plans').delete().eq('user_id', userId);
    await supabaseAdmin.from('growth_plans').insert({ user_id: userId, plan_data: plan });
    return NextResponse.json(plan);
  }

  let productUrl = body.url || '';
  let industryHint = 'generic';
  if (!productUrl) { const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url, industry').eq('user_id', userId).single(); productUrl = onboarding?.product_url || ''; industryHint = onboarding?.industry || 'generic'; }
  if (!productUrl) return NextResponse.json({ error: 'No URL found.' }, { status: 400 });
  const keyUrl = normUrl(productUrl);

  // 🔥 CACHE CHECK
  try {
    const { data: cached } = await supabaseAdmin.from('scan_cache').select('plan_json, created_at').eq('user_id', userId).eq('target_url', keyUrl).single();
    if (cached && Date.now() - new Date(cached.created_at).getTime() < 6 * 3600 * 1000) {
      return NextResponse.json({ ...cached.plan_json, cached: true });
    }
  } catch (e) { /* table might not exist yet */ }

  let rateLimited = false;
  try { const since = new Date(Date.now() - SCAN_WINDOW_MS).toISOString(); const { count } = await supabaseAdmin.from('scan_log').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('target_url', keyUrl).gte('created_at', since); if ((count || 0) >= SCAN_LIMIT) rateLimited = true; } catch (e: any) { console.warn('scan_log error:', e?.message); }
  if (rateLimited) return NextResponse.json({ engine_version: ENGINE_VERSION, fixes: [], read_failed: true, rate_limited: true, message: "You've scanned this website 3 times in the last hour. Wait a bit, or paste your page text below to run checks now.", generated_at: new Date().toISOString(), debug: { status: 'failed', reader: 'none', error: 'rate-limited', footerStatus: 'could not check' } });
  try { await supabaseAdmin.from('scan_log').insert({ user_id: userId, target_url: keyUrl, created_at: new Date().toISOString() }); } catch (e: any) { console.warn('scan_log insert failed:', e?.message); }

  const home = await scrapePageDetailed(productUrl).catch(() => ({ html: '', markdown: '', metadata: { title: '', description: '' }, ok: false, status: 'failed', textLen: 0, totalChars: 0, truncated: false, last300: '', source: 'none', httpStatus: null, error: 'scrape threw', readerBreakdown: {} }));

  if (home.status === 'blocked') {
    const plan = { engine_version: ENGINE_VERSION, fixes: [], read_failed: true, blocked: true, message: "This website asked our tool to verify it's human, so we can't read it right now. Try again in a few minutes, or paste your page text below.", generated_at: new Date().toISOString(), debug: { status: 'blocked', reader: home.source, error: 'bot-challenge', httpStatus: home.httpStatus, footerStatus: 'could not check', readerBreakdown: (home as any).readerBreakdown } };
    await supabaseAdmin.from('growth_plans').delete().eq('user_id', userId); await supabaseAdmin.from('growth_plans').insert({ user_id: userId, plan_data: plan }); return NextResponse.json(plan);
  }
  if (!home.ok) {
    const plan = { engine_version: ENGINE_VERSION, fixes: [], read_failed: true, message: "We could not read this website fully, so we can't check it yet. Please try again or check the address.", generated_at: new Date().toISOString(), debug: { status: 'failed', reader: home.source, error: home.error || (home.textLen < 800 ? 'thin content' : 'no title and no heading found'), httpStatus: home.httpStatus, charsRead: home.textLen, totalChars: home.totalChars, truncated: home.truncated, last300: home.last300, footerStatus: 'could not check', readerBreakdown: (home as any).readerBreakdown } };
    await supabaseAdmin.from('growth_plans').delete().eq('user_id', userId); await supabaseAdmin.from('growth_plans').insert({ user_id: userId, plan_data: plan }); return NextResponse.json(plan);
  }

  const ps = await getLivePageSpeed(productUrl);
  const { fixes, siteType, footerStatus, debug } = analyze({ html: home.html, markdown: home.markdown, metadata: home.metadata, ps, productUrl, userChoice });
  const plan = { engine_version: ENGINE_VERSION, fixes, site_type: siteType, industry_hint: industryHint, generated_at: new Date().toISOString(), live_data: true, message: fixes.length === 0 ? 'No critical issues found — your site looks healthy.' : undefined, debug: { status: 'ok', reader: home.source, error: null, httpStatus: home.httpStatus, charsRead: home.textLen, totalChars: home.totalChars, truncated: home.truncated, last300: home.last300, footerStatus, readerBreakdown: (home as any).readerBreakdown, ...debug } };
  
  await supabaseAdmin.from('growth_plans').delete().eq('user_id', userId); await supabaseAdmin.from('growth_plans').insert({ user_id: userId, plan_data: plan });
  
  // 🔥 CACHE SAVE
  try {
    await supabaseAdmin.from('scan_cache').upsert({ user_id: userId, target_url: keyUrl, plan_json: plan, created_at: new Date().toISOString() }, { onConflict: 'user_id,target_url' });
  } catch (e) { /* ignore if table missing */ }

  return NextResponse.json(plan);
}