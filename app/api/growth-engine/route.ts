import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';
import { scrapePageDetailed } from '../../../lib/enrich';

export const maxDuration = 60;

const ENGINE_VERSION = 'v29-explicit-verified';
const PSI = (u: string) => `https://pagespeed.web.dev/analysis?url=${encodeURIComponent(u)}`;
const CTA_RE = /\b(book|call|contact|appointment|whatsapp|buy|sign ?up|get started|start|schedule|reserve|order|quote|estimate|request)\b/i;
const SCAN_LIMIT = 3;
const SCAN_WINDOW_MS = 60 * 60 * 1000;
const BOT_CHALLENGE = /checking your browser|just a moment|verify you are human|attention required|access denied|enable javascript and cookies|captcha|cf-chl|_cf_chl|are you a robot/i;
const CURRENT_YEAR = 2026;

const clean = (s: string) => (s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const normUrl = (u: string) => (u || '').trim().replace(/\/$/, '');
const isBlockedLocal = (s: string) => BOT_CHALLENGE.test((s || '').slice(0, 600));
const decodeEntities = (s: string) => (s || '')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
  .replace(/&rsquo;/g, "'").replace(/&lsquo;/g, "'").replace(/&ldquo;/g, '"').replace(/&rdquo;/g, '"')
  .replace(/\s+/g, ' ').trim();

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
  markdown.split(/\n+/).forEach(line => { const t = line.replace(/^#+\s*/, '').replace(/[*_]/g, '').trim(); if (t && t.length <= 40 && CTA_RE.test(t)) found.add(t); });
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

// 🔥 FIX #1: contact path found if ANY anchor text/href has these, OR mailto:/tel:/email/phone in raw HTML or rendered text.
const CONTACT_ANCHOR_RE = /contact|about|hire|book|get[-_ ]?started|work[-_ ]?with[-_ ]?me/i;
const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const PHONE_RE = /tel:|\+?\d[\d\s-]{7,}/i;
function contactPathFound(html: string, text: string): boolean {
  const h = html || '', t = text || '';
  if (anchors(h).some(a => CONTACT_ANCHOR_RE.test(a.text) || CONTACT_ANCHOR_RE.test(a.href))) return true;
  if (/href=["']mailto:/i.test(h) || /href=["']tel:/i.test(h)) return true;
  if (EMAIL_RE.test(h) || EMAIL_RE.test(t)) return true;
  if (PHONE_RE.test(h) || PHONE_RE.test(t)) return true;
  if (CONTACT_ANCHOR_RE.test(t)) return true;
  return false;
}

// 🔥 FIX #2: meta must be complete sentence(s), <=160, end with period, never ellipsis.
const normMeta = (s: string) => (s || '').replace(/\s+/g, ' ').replace(/[…]+$/, '').trim();
const ensurePeriodMeta = (s: string) => { const t = normMeta(s); if (!t) return ''; return /[.!?]$/.test(t) ? t : t + '.'; };
function extractSentences(text: string): string[] {
  const t = (text || '').replace(/\s+/g, ' ');
  return (t.match(/[^.!?]+[.!?]+/g) || []).map(s => s.trim()).filter(s => s.length > 15);
}
function finalizeMeta(existing: string, sentences: string[]): { text: string; count: number } {
  const base = normMeta(existing);
  if (base) {
    if (base.length <= 160) { const t = ensurePeriodMeta(base); return { text: t, count: t.length }; }
    const sents = base.match(/[^.!?]+[.!?]+/g) || [base];
    let acc = '';
    for (const s of sents) { const cand = (acc ? acc + ' ' : '') + s.trim(); if (cand.length <= 157) acc = cand; else break; }
    if (!acc) { const cut = base.slice(0, 157); const sp = cut.lastIndexOf(' '); acc = sp > 40 ? cut.slice(0, sp) : cut; }
    const t = ensurePeriodMeta(acc); return { text: t, count: t.length };
  }
  let acc = '';
  for (const s of (sentences || [])) { const cand = (acc ? acc + ' ' : '') + s; if (cand.length <= 157) acc = cand; else break; }
  const t = ensurePeriodMeta(acc); return { text: t, count: t.length };
}

// 🔥 FIX #4: first 3 file names of images with bad/empty alt.
function badAltImageNames(html: string): string[] {
  const imgs = html.match(/<img\s[^>]*>/gi) || [];
  const bad = imgs.filter(i => { const alt = (i.match(/alt=["']([^"']*)["']/i) || [])[1] || ''; return !alt.trim() || /image not found|placeholder|untitled/i.test(alt); });
  return bad.map(i => { const s = (i.match(/src=["']([^"']+)["']/i) || [])[1] || ''; const c = s.split('?')[0].split('#')[0]; return (c.split('/').pop() || '').trim(); }).filter(Boolean).slice(0, 3);
}

// 🔥 FIX #5: service-signal regex for the blog hint.
const SERVICE_HINT_RE = /\bi (fix|build|make|design)\b|\bpricing\b|\bprice list\b|get started|hire me|work with me|no deposit|no quote/i;

const ALT_NOISE = /^(image not found|logo|banner|icon|placeholder|untitled|the image|img)$/i;
// 🔥 FIX #3: brand = title part matching the domain core. NEVER the H1.
function brandFrom(title: string, domain: string, nav: string[]): string {
  const core = (domain || '').replace(/^https?:\/\//, '').replace(/^www\./, '').split('.')[0].toLowerCase().replace(/[^a-z0-9]/g, '');
  const parts = (title || '').split(/[|–—·\-]/).map(s => s.trim()).filter(Boolean);
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (core) { const m = parts.find(p => norm(p).includes(core) || core.includes(norm(p))); if (m) return m; }
  if (parts.length) return parts.slice().sort((a, b) => a.split(/\s+/).length - b.split(/\s+/).length)[0];
  const navName = (nav || []).find(n => n.length >= 3 && n.length <= 30 && !ALT_NOISE.test(n) && !/^(home|about|contact|services|pricing|blog)$/i.test(n));
  return navName || '';
}
function topicFrom(nav: string[], text: string): string {
  const navTopic = nav.find(n => /(travel|food|tech|fitness|adventure|lifestyle|budget|trek|guide|stories|recipes|hotel|resort|university|college|school|institute|gaming|esports|cafe|coffee) (blog|site|guide|magazine|in|hotel|resort|center|cafe|club|arena)/i.test(n));
  if (navTopic) return navTopic;
  const m = text.match(/([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+(Travel|Food|Tech|Fitness|Adventure|Lifestyle|Hotel|Resort|University|College|School|Institute|Gaming|Esports|Cafe|Coffee)/i);
  if (m) return `${m[1]} ${m[2]}`;
  return '';
}

type SiteType = 'hotel' | 'clinic' | 'restaurant' | 'shop' | 'blog' | 'service' | 'portfolio' | 'education' | 'entertainment' | 'coworking' | 'other';
const VALID_TYPES: SiteType[] = ['hotel', 'clinic', 'restaurant', 'shop', 'blog', 'service', 'portfolio', 'education', 'entertainment', 'coworking', 'other'];
const DEFINING: Record<string, string[]> = {
  hotel: ['hotel', 'resort', 'suite', 'villa', 'inn', 'lodge', 'check-in', 'check out', 'per night', 'room rate', 'book a room', 'guest room', 'accommodation'],
  restaurant: ['restaurant', 'cafe', 'coffee shop', 'cuisine', 'chef', 'dining', 'dish', 'menu', 'food', 'drink', 'book a table', 'brunch', 'bistro'],
  clinic: ['clinic', 'doctor', 'dentist', 'dental', 'medical', 'patient', 'appointment', 'therapy', 'hospital', 'treatment', 'physio', 'dermatolog', 'surgeon'],
  shop: ['add to cart', 'shopping cart', 'checkout', 'shipping', 'in stock', 'out of stock', 'buy now', 'product', 'store', 'ecommerce', 'place order'],
  blog: ['blog', 'stories', 'recipes', 'journal', 'newsletter', 'read more', 'posted', 'written by', 'author', 'itinerary', 'travel guide'],
  portfolio: ['case stud', 'my work', 'portfolio', 'hire me', 'freelance', 'designer', 'developer', 'creative'],
  education: ['university', 'college', 'school', 'admissions', 'faculty', 'student', 'course', 'degree', 'campus', 'academy', 'enroll', 'apply now'],
  entertainment: ['gaming', 'esports', 'e-sports', 'pc bang', 'internet cafe', 'warnet', 'arcade', 'console', 'vr', 'billiard', 'bowling', 'karaoke', 'futsal', 'arena', 'venue', 'event hall', 'rental', 'playstation', 'xbox'],
  coworking: ['coworking', 'co-working', 'office space', 'hot desk', 'meeting room', 'workspace', 'shared office'],
};
function detectSiteType(url: string, title: string, meta: string, h1: string, body: string): { type: SiteType; confidence: number } {
  const domain = url.toLowerCase();
  const headerText = `${title} ${meta} ${h1}`.toLowerCase();
  const bodyText = body.toLowerCase();
  if (domain.includes('.edu') || domain.includes('.ac.')) return { type: 'education', confidence: 0.95 };
  if (domain.includes('.gov')) return { type: 'service', confidence: 0.95 };
  if (/^shop\.|^store\./i.test(domain.replace(/^https?:\/\//, ''))) return { type: 'shop', confidence: 0.9 };

  const score: Record<string, number> = {};
  for (const [type, words] of Object.entries(DEFINING)) {
    let s = 0;
    for (const w of words) {
      const hm = (headerText.match(new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'g')) || []).length;
      const bm = (bodyText.match(new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'g')) || []).length;
      s += hm * 3 + bm;
    }
    score[type] = s;
  }
  const ranked = Object.entries(score).sort((a, b) => b[1] - a[1]);
  const top = ranked[0];
  const runner = ranked[1] ? ranked[1][1] : 0;
  if (top && top[1] >= 2 && top[1] >= runner + 1) return { type: top[0] as SiteType, confidence: 0.8 };
  return { type: 'other', confidence: 0.4 };
}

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

// 🔥 NEW: Added 'verified' and 'check_step' to the Prob type for the PDF.
type Prob = { 
  theme: string; title: string; source: string; evidence: string; before: string; after: string; copy: string; strategy: string; psUrl?: string; severity: number;
  verified: boolean; check_step: string;
};

function analyze(opts: { html: string; markdown: string; metadata: { title: string; description: string }; ps: any; productUrl: string; userChoice: SiteType | null }) {
  const { html, markdown, metadata, ps, productUrl, userChoice } = opts;
  const title = decodeEntities(metadata.title || clean((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '') || clean((markdown.match(/^Title:\s*(.+)$/m) || [])[1] || ''));
  const metaDesc = decodeEntities(detectMetaDesc(html, metadata));
  const h1 = decodeEntities(detectH1(html, markdown));
  const ctas = detectCtas(html, markdown);
  const readableText = markdown || clean(html);
  const nav = navLinks(html, markdown);
  const footer = footerInfo(html, readableText);
  const detected = detectSiteType(productUrl, title, metaDesc, h1, readableText);
  const siteType: SiteType = userChoice || (detected.confidence >= 0.8 ? detected.type : 'other');
  const brand = brandFrom(title, productUrl, nav); // 🔥 FIX #3: domain-matched, never H1
  const topic = topicFrom(nav, readableText);
  const metaVerifiable = !!html;

  const low = readableText.toLowerCase();
  const contactFound = contactPathFound(html, readableText); // 🔥 FIX #1

  // 🔥 FIX #2: build the meta copy once, complete sentence, <=160, period, no ellipsis.
  const sentences = extractSentences(readableText);
  const metaFinal = finalizeMeta(metaDesc, sentences);
  let metaCopy = metaFinal.text;
  if (!metaCopy) { const fb = normMeta(`${brand} — ${topic}`).slice(0, 157); metaCopy = ensurePeriodMeta(fb); }
  const metaCount = metaCopy.length;

  const probs: Prob[] = [];

  if (productUrl && productUrl.startsWith('http://')) probs.push({ theme: 'Security', title: 'Move the site to https', source: 'Live check',
    evidence: 'The page is served over http, not https.', before: 'Browsers show a "Not secure" warning, which scares visitors and hurts rankings.',
    after: 'Ask your developer to enable an SSL certificate so the site loads over https.', copy: '', strategy: 'Serve the site over https.', severity: 3,
    verified: true, check_step: 'Look at your browser address bar — does it show a lock icon and "https://"?' });

  if (titleIsVague(title)) probs.push({ theme: 'SEO', title: 'Make your page title describe the site', source: 'Live SEO check',
    evidence: `Page title reads "${title || '(none)'}" — too short or generic for search engines.`,
    before: 'Visitors and Google see a title that does not say what the site is, so fewer people click through.',
    after: 'Rewrite the page title so it names the site and what it offers.',
    copy: cap(`${brand || '[your site name]'} | ${topic || '[what you offer]'}`, 100),
    strategy: 'Write a page title that names the site and its topic.', severity: 3,
    verified: true, check_step: 'Look at the browser tab at the very top of your screen. Does it clearly say what your business does?' });

  if (!metaDesc && metaVerifiable) probs.push({ theme: 'SEO', title: 'Add a meta description', source: 'Live SEO check',
    evidence: `No meta description found in the page metadata or HTML head. Recommended (${metaCount} chars): "${metaCopy}"`,
    before: 'Search results show a random snippet instead of a clear one-line pitch, which lowers clicks.',
    after: 'Add a 1–2 sentence meta description that says what the site offers.',
    copy: metaCopy, strategy: 'Add a one-line meta description so Google shows a clear pitch.', severity: 2,
    verified: true, check_step: 'Right-click your page → View Page Source → Search for "meta name=description".' });
  else if (metaDesc && metaDesc.length > 160) probs.push({ theme: 'SEO', title: 'Shorten your meta description', source: 'Live SEO check',
    evidence: `Meta description is ${metaDesc.length} characters; Google cuts it off around 160. Recommended (${metaCount} chars): "${metaCopy}"`,
    before: 'The part past 160 characters is hidden in search results.', after: 'Trim the meta description to about 150–160 characters.',
    copy: metaCopy, strategy: 'Keep the meta description under 160 characters.', severity: 1,
    verified: true, check_step: 'Right-click your page → View Page Source → Search for "meta name=description" and count the characters.' });

  if (!h1) probs.push({ theme: 'SEO', title: 'Add a clear main heading (H1)', source: 'Live page scan',
    evidence: 'No main H1 heading found in the rendered page or markdown.',
    before: "Without a clear H1, readers and search engines miss the page's main topic.",
    after: 'Add one short H1 at the top that states what the page is about.',
    copy: '[Add a one-line heading describing this page]', strategy: 'Give the page one clear main heading.', severity: 2,
    verified: true, check_step: 'Right-click your page → View Page Source → Search for "<h1".' });

  const imgs = html.match(/<img\s[^>]*>/gi) || [];
  const badImgTags = imgs.filter(i => { const alt = (i.match(/alt=["']([^"']*)["']/i) || [])[1] || ''; return !alt.trim() || /image not found|placeholder|untitled/i.test(alt); });
  const badAlt = badImgTags.length;
  const badAltNames = badAltImageNames(html); // 🔥 FIX #4
  if (badAlt > 0) probs.push({ theme: 'Accessibility', title: 'Fix missing or broken image descriptions', source: 'Live check',
    evidence: `${badAlt} image${badAlt > 1 ? 's' : ''} have empty alt text or alt "Image not found".${badAltNames.length ? ` Files: ${badAltNames.join(', ')}.` : ''}`,
    before: 'Screen readers and search engines cannot tell what those images show.',
    after: 'Add a short, real description to each image, or fix the broken image files.', copy: '', strategy: 'Give every image a real alt description.', severity: 2,
    verified: true, check_step: `Right-click the image(s) mentioned above (${badAltNames.join(', ')}) → Inspect → Check the "alt" attribute.` });

  const hashLinks = anchors(html).filter(a => a.href === '#' || a.href === '').length;
  if (hashLinks > 0) probs.push({ theme: 'Links', title: 'Fix links that go nowhere', source: 'Live check',
    evidence: `${hashLinks} link${hashLinks > 1 ? 's' : ''} point to "#" (dead links).`,
    before: 'Visitors click and nothing happens, which looks broken and loses trust.',
    after: 'Point those links to the real page, or remove them until the page exists.', copy: '', strategy: 'Make every link go somewhere real.', severity: 2,
    verified: true, check_step: 'Click every button and link on your homepage. Do they all take you to a real page?' });

  const adminLinks = anchors(html).filter(a => /(wp-admin|\?p=|&p=|edit=|preview=|\/admin\/)/i.test(a.href)).length;
  if (adminLinks > 0) probs.push({ theme: 'Links', title: 'Remove leftover admin links', source: 'Live check',
    evidence: `${adminLinks} link${adminLinks > 1 ? 's' : ''} still contain admin/edit parameters.`,
    before: 'Visitors can land on admin-style URLs or see broken social links.', after: 'Replace those links with the clean public URLs.', copy: '', strategy: 'Clean up links that still carry admin parameters.', severity: 1,
    verified: true, check_step: 'Hover over your social media icons in the footer. Do the links look clean (e.g., facebook.com/yourname) or messy (e.g., ?p=123)?' });

  const TYPOS: [string, string][] = [['Right Reserved', 'All Rights Reserved'], ['Recieve', 'Receive'], ['Seperate', 'Separate'], ['occured', 'occurred'], ['accomodation', 'accommodation'], ['resturant', 'restaurant']];
  const typoHit = TYPOS.find(([bad]) => readableText.includes(bad));
  if (typoHit) probs.push({ theme: 'Content', title: 'Fix a spelling mistake', source: 'Live check',
    evidence: `Found "${typoHit[0]}" — should be "${typoHit[1]}".`, before: 'A visible typo on the page makes the business look careless.',
    after: `Correct "${typoHit[0]}" to "${typoHit[1]}".`, copy: typoHit[1], strategy: 'Fix the typo so the page reads professionally.', severity: 1,
    verified: true, check_step: `Use Ctrl+F (or Cmd+F) on your page and search for "${typoHit[0]}".` });

  if (!contactFound) probs.push({ theme: 'Contact', title: 'Add contact details', source: 'Live page scan', // 🔥 FIX #1
    evidence: 'No phone, email or contact path found on the page.', before: 'Visitors who want to reach you have no way to do it, so you lose leads.',
    after: 'Add a phone number, an email address, or a short contact form.', copy: '[Add your phone and email here]', strategy: 'Make it easy for visitors to reach you.', severity: 2,
    verified: true, check_step: 'Scroll through your menu and footer — look for a phone number, email, or contact link.' });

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
      probs.push({ theme: 'Performance', title: t2, source: 'Live speed test', evidence: frags.join('; ').trim(), before, after, copy: '', psUrl: PSI(productUrl), strategy, severity: 3,
        verified: true, check_step: 'Visit pagespeed.web.dev, enter your URL, and compare the scores shown there.' });
    }
  }

  if (siteType === 'shop') {
    if (!/add to cart|buy now/i.test(low)) probs.push({ theme: 'CTA', title: 'Make "Add to cart" obvious', source: 'Live page scan', evidence: 'No clear add-to-cart button found on product pages.', before: "Shoppers can't see how to buy, so they leave.", after: 'Put a clear "Add to cart" button on product pages.', copy: '[Add an "Add to cart" button]', strategy: 'Make the buy step obvious on product pages.', severity: 3,
      verified: true, check_step: 'Go to a product page. Is there a big, obvious button to buy it?' });
    if (!/shipping|delivery|free ship/i.test(low)) probs.push({ theme: 'Trust', title: 'Show shipping before checkout', source: 'Live page scan', evidence: 'No shipping info found.', before: 'Hidden shipping costs cause cart abandonment.', after: 'Show shipping cost or a free-shipping threshold early.', copy: '[Add your real shipping policy]', strategy: 'Show shipping cost early.', severity: 2,
      verified: true, check_step: 'Add an item to your cart. Do you see shipping costs before you enter your credit card?' });
  } else if (siteType === 'hotel') {
    const bookAnchor = anchors(html).find(a => /book|reserve/i.test(a.text));
    if (!bookAnchor) probs.push({ theme: 'CTA', title: 'Add a booking button', source: 'Live page scan', evidence: 'No "Book" or "Reserve" button found on the page.', before: 'Guests who want to book have no clear button to start.', after: 'Add a visible "Book Now" button near the top that opens your booking page.', copy: '[Add a "Book Now" button linking to your booking page]', strategy: 'Give guests one obvious button to start booking.', severity: 3,
      verified: true, check_step: 'Look at the top of your homepage. Is there a clear "Book Now" button?' });
    else if (bookAnchor.href === '#' || bookAnchor.href === '') probs.push({ theme: 'Links', title: 'Make the booking button work', source: 'Live check', evidence: `The "${bookAnchor.text}" button links to "#" (it does nothing).`, before: 'Guests tap Book and nothing happens, so they leave.', after: 'Point the booking button to your real booking page or widget.', copy: '', strategy: 'Link the booking button to a working booking page.', severity: 3,
      verified: true, check_step: 'Click your "Book Now" button. Does it actually open a booking page?' });
    const hasRooms = /room|suite|view all rooms/i.test(low);
    const hasRates = /\$\d|npr|usd|rp\s?\d|from \$|from \d|per night|\/night|price/i.test(low);
    if (hasRooms && !hasRates) probs.push({ theme: 'Trust', title: 'Show room rates', source: 'Live page scan', evidence: 'Room types are listed but no prices or "from" rates are visible.', before: 'Guests cannot compare or decide without a price, so they go to a booking site.', after: 'Show a "from" price or rate per night next to each room type.', copy: '[Add your real "from" rate per room type]', strategy: 'Display room rates so guests can decide.', severity: 2,
      verified: true, check_step: 'Look at your room listings. Is there a price visible next to each room?' });
    const hasCalendar = /su\s*\|\s*mo\s*\|\s*tu|check-in date|check-out date|datepicker|calendar/i.test(readableText) || /<input[^>]*type=["']date["']/i.test(html);
    if (!hasCalendar) probs.push({ theme: 'CTA', title: 'Add a booking calendar', source: 'Live page scan', evidence: 'No date picker or booking calendar found on the page.', before: 'Guests cannot check availability without a calendar, so they leave.', after: 'Add a check-in / check-out date picker or your booking widget.', copy: '[Add your booking widget embed here]', strategy: 'Let guests pick dates and see availability.', severity: 2,
      verified: true, check_step: 'Try to book a room. Can you pick dates on a calendar?' });
    const yearHits = (readableText.match(/\b(20\d{2})\b/g) || []).map(Number).filter(y => y >= 2000 && y <= CURRENT_YEAR);
    const oldReview = yearHits.find(y => y < CURRENT_YEAR - 2);
    if (oldReview) probs.push({ theme: 'Trust', title: 'Refresh guest reviews', source: 'Live page scan', evidence: `A review is dated ${oldReview}, which is more than 2 years old.`, before: 'Old reviews make the property feel outdated to new guests.', after: 'Add recent guest reviews from the last year.', copy: '[Add a recent guest quote here]', strategy: 'Keep reviews fresh so guests trust the property.', severity: 1,
      verified: true, check_step: 'Read your reviews. Are any of them older than 2 years?' });
  } else if (siteType === 'clinic' || siteType === 'restaurant') {
    if (!/tel:|call us|phone|whatsapp|book/i.test(low)) probs.push({ theme: 'CTA', title: 'Make the phone number clickable', source: 'Live page scan', evidence: 'No tap-to-call number found.', before: "Mobile visitors can't call with one tap, so you lose leads.", after: 'Add a tappable phone number near the top.', copy: '[Add your real phone number as a tap-to-call link]', strategy: 'Give visitors one tap to call you.', severity: 3,
      verified: true, check_step: 'Open your site on a phone. Can you tap the phone number to call directly?' });
  } else if (siteType === 'blog' || siteType === 'portfolio') {
    if (!contactFound) probs.push({ theme: 'Contact', title: 'Add a clear contact path', source: 'Live page scan', evidence: 'No contact or "work with me" link found.', before: 'Readers who want to reach you have no obvious way to do it.', after: 'Add a visible "Contact" or "Work with me" link in the menu and footer.', copy: '[Add a contact or work-with-me link here]', strategy: 'Make it easy for readers to reach you.', severity: 2,
      verified: true, check_step: 'Look at your main menu and footer. Is there a clear way to contact you?' }); // 🔥 FIX #1
  } else if (siteType === 'education') {
    if (!/admissions|apply|enroll/i.test(low)) probs.push({ theme: 'CTA', title: 'Add an admissions or application link', source: 'Live page scan', evidence: 'No clear admissions or application path found.', before: 'Prospective students cannot easily apply.', after: 'Add a prominent "Apply Now" or "Admissions" button.', copy: '[Add an "Apply Now" button]', strategy: 'Make the application process clear.', severity: 3,
      verified: true, check_step: 'Look at your homepage. Is there a clear "Apply Now" button?' });
    if (!/program|course|degree|faculty/i.test(low)) probs.push({ theme: 'Content', title: 'List your programs or courses', source: 'Live page scan', evidence: 'No academic programs or courses listed.', before: 'Students cannot see what you offer.', after: 'Add a section listing your degrees, courses, or faculties.', copy: '[Add a "Programs" section]', strategy: 'Showcase your academic offerings.', severity: 2,
      verified: true, check_step: 'Can a student easily find a list of your courses or degrees?' });
  }

  const serviceHint = siteType === 'blog' && SERVICE_HINT_RE.test(readableText); // 🔥 FIX #5

  const top = probs.sort((a, b) => b.severity - a.severity).slice(0, 3);
  const fixes = top.map(p => ({
    theme: p.theme, title: p.title, sources: [p.source], confidence: 1, evidence: [p.evidence],
    action: p.strategy, before: cap(p.before, 150), after: cap(p.after, 160),
    copy_ready: isInstructionOnly(p.copy) ? '' : cap(p.copy, 160),
    psUrl: p.psUrl || '', data_source: 'live-only', site_type: siteType,
    verified: p.verified, check_step: p.check_step, // 🔥 Pass the new fields to the frontend
  }));

  return { fixes, siteType, serviceHint, detection: detected, footerStatus: (footer.elementPresent || footer.textHasFooter) ? 'yes' : 'no', debug: { titleRead: title || '(none)', metaRead: metaDesc || '(none)', h1Read: h1 || '(none)', brand, topic, ctas, nav, siteType, userChoice: userChoice || null, detectedType: detected.type, detectedConfidence: detected.confidence, serviceHint } };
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
  const pastedText: string = (body.pastedText || '').trim();
  const rawChoice = (body.businessType || '').trim();
  const userChoice: SiteType | null = VALID_TYPES.includes(rawChoice as SiteType) ? (rawChoice as SiteType) : null;

  if (pastedText) {
    if (isBlockedLocal(pastedText)) return NextResponse.json({ engine_version: ENGINE_VERSION, fixes: [], read_failed: true, blocked: true, message: "That pasted text looks like a bot-verification page, not your homepage. Paste the visible text of your real homepage instead.", generated_at: new Date().toISOString(), debug: { status: 'blocked', reader: 'paste', error: 'bot-challenge', footerStatus: 'could not check' } });
    const { fixes, siteType, serviceHint, debug } = analyze({ html: '', markdown: pastedText, metadata: { title: '', description: '' }, ps: null, productUrl: '', userChoice });
    const plan = { engine_version: ENGINE_VERSION, fixes, site_type: siteType, service_hint: serviceHint, generated_at: new Date().toISOString(), live_data: true, mode: 'pasted', message: fixes.length === 0 ? 'No critical issues found in the text you pasted.' : undefined, debug: { status: 'ok', reader: 'paste', error: null, ...debug } };
    await supabaseAdmin.from('growth_plans').delete().eq('user_id', userId);
    await supabaseAdmin.from('growth_plans').insert({ user_id: userId, plan_data: plan });
    return NextResponse.json(plan);
  }

  let productUrl = body.url || '';
  let industryHint = 'generic';
  if (!productUrl) { const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url, industry').eq('user_id', userId).single(); productUrl = onboarding?.product_url || ''; industryHint = onboarding?.industry || 'generic'; }
  if (!productUrl) return NextResponse.json({ error: 'No URL found.' }, { status: 400 });
  const keyUrl = normUrl(productUrl);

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
  const { fixes, siteType, serviceHint, footerStatus, debug } = analyze({ html: home.html, markdown: home.markdown, metadata: home.metadata, ps, productUrl, userChoice });
  const plan = { engine_version: ENGINE_VERSION, fixes, site_type: siteType, service_hint: serviceHint, industry_hint: industryHint, generated_at: new Date().toISOString(), live_data: true, message: fixes.length === 0 ? 'No critical issues found — your site looks healthy.' : undefined, debug: { status: 'ok', reader: home.source, error: null, httpStatus: home.httpStatus, charsRead: home.textLen, totalChars: home.totalChars, truncated: home.truncated, last300: home.last300, footerStatus, readerBreakdown: (home as any).readerBreakdown, ...debug } };

  await supabaseAdmin.from('growth_plans').delete().eq('user_id', userId); await supabaseAdmin.from('growth_plans').insert({ user_id: userId, plan_data: plan });
  try {
    await supabaseAdmin.from('scan_cache').upsert({ user_id: userId, target_url: keyUrl, plan_json: plan, created_at: new Date().toISOString() }, { onConflict: 'user_id,target_url' });
  } catch (e) { /* ignore */ }

  return NextResponse.json(plan);
}