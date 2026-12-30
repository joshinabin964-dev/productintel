import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';
import { crawlKeyPages } from '../../../lib/enrich';

const ENGINE_VERSION = 'v14-type-aware';
const PSI_LINK = (u: string) => `https://pagespeed.web.dev/analysis?url=${encodeURIComponent(u)}`;

// ---------- parse the RENDERED_DOM_SUMMARY lines ----------
function readLine(text: string, key: string): string {
  const m = text.match(new RegExp(`${key}:\\s*(.+)`, 'i'));
  return m ? m[1].trim() : '';
}
function parseQuoted(s: string): string[] { return (s.match(/"([^"]{2,50})"/g) || []).map(x => x.replace(/"/g, '')); }
function parseCsv(s: string): string[] { return s.split(',').map(x => x.trim()).filter(x => x && x !== 'none' && x !== 'none detected'); }

// ---------- SITE TYPE DETECTION (from the page itself) ----------
type SiteType = 'blog' | 'local' | 'ecommerce' | 'saas' | 'portfolio' | 'generic';
function detectSiteType(text: string, title: string): SiteType {
  const t = (text + ' ' + title).toLowerCase();
  const score: Record<SiteType, number> = { blog: 0, local: 0, ecommerce: 0, saas: 0, portfolio: 0, generic: 0 };
  if (/blog|travel|stories|recipes|journal|newsletter|subscribe|read more|posted|written by|author|categories|tags|rss|guide|itinerary|nepal|asia/.test(t)) score.blog += 3;
  if (/add to cart|checkout|shopping cart|free shipping|in stock|product|\$\d|price:|buy now/.test(t)) score.ecommerce += 3;
  if (/book an? appointment|call us|tel:|opening hours|business hours|service area|find us|directions|address:/.test(t)) score.local += 3;
  if (/free trial|sign up free|pricing|per month|per user|monthly|log in|dashboard|features|plans/.test(t)) score.saas += 3;
  if (/case stud|my work|portfolio|hire me|let'?s work together|projects|clients/.test(t)) score.portfolio += 3;
  const best = (Object.entries(score) as [SiteType, number][]).sort((a, b) => b[1] - a[1])[0];
  return best[1] >= 2 ? best[0] : 'generic';
}

// ---------- helpers ----------
function titleIsVague(title: string): boolean {
  if (!title || title === 'none') return true;
  const t = title.trim();
  if (t.length < 15) return true;
  if (/^(namaste|hello|hi|welcome|home|untitled|index of)\b/i.test(t)) return true;
  if (!/[a-z]{4,}/i.test(t)) return true; // no real word
  return false;
}
function brandFrom(url: string): string {
  const host = url.replace(/^https?:\/\//, '').split('/')[0];
  const name = host.replace(/^www\./, '').split('.')[0];
  return name.replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) || 'your site';
}
function topicWords(text: string): string {
  const m = text.match(/(nepal|travel|asia|india|food|photography|writing|tech|fitness|recipes|adventure|digital nomad|budget)/i);
  return m ? m[1][0].toUpperCase() + m[1].slice(1) : 'travel';
}

// ---------- LIVE PageSpeed (correct INP key + provenance) ----------
async function getLivePageSpeed(url: string) {
  try {
    const key = process.env.PAGESPEED_API_KEY || '';
    const res = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(url)}&strategy=mobile&category=performance&category=seo&category=accessibility${key ? `&key=${key}` : ''}`);
    if (!res.ok) return null;
    const d = await res.json();
    const a = d?.lighthouseResult?.audits || {};
    return {
      inp: a['interaction-to-next-paint']?.numericValue,   // 🔥 INP ONLY. no TTI fallback.
      lcp: a['largest-contentful-paint']?.numericValue,
      cls: a['cumulative-layout-shift']?.numericValue,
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
  let industryHint = 'generic';
  if (!productUrl) {
    const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url, industry').eq('user_id', userId).single();
    productUrl = onboarding?.product_url || ''; industryHint = onboarding?.industry || 'generic';
  }
  if (!productUrl) return NextResponse.json({ error: 'No URL found.' }, { status: 400 });

  const multiPageData = await crawlKeyPages(productUrl, industryHint).catch(() => '');
  const pages: Record<string, string> = {};
  if (multiPageData) multiPageData.split('--- ').forEach(sec => { const m = sec.match(/^([A-Z]+) \(([^)]+)\) ---\n([\s\S]*)/); if (m) pages[m[1]] = m[3].trim(); });
  const homepage = pages.HOMEPAGE || '';
  const liveOk = homepage.length > 200;

  const title = readLine(homepage, 'TITLE');
  const meta = readLine(homepage, 'META_DESCRIPTION');
  const h1Raw = readLine(homepage, 'H1');
  const h1 = (h1Raw && h1Raw !== 'none detected') ? parseQuoted(h1Raw)[0] || h1Raw : '';
  const ctas = parseQuoted(readLine(homepage, 'BUTTONS'));
  const navLinks = parseCsv(readLine(homepage, 'NAV_LINKS'));
  const footerPresent = /FOOTER:\s*present/i.test(homepage);
  const footerLinks = parseCsv(readLine(homepage, 'FOOTER_LINKS'));

  const siteType = detectSiteType(homepage, title);
  const brand = brandFrom(productUrl);
  const ps = await getLivePageSpeed(productUrl);

  // ---------- build candidate problems (deterministic, type-aware) ----------
  type Prob = { theme: string; title: string; source: string; evidence: string; before: string; after: string; copy: string; severity: number };
  const probs: Prob[] = [];

  // SEO: title / meta / h1 (all site types)
  if (titleIsVague(title)) {
    probs.push({ theme: 'SEO', title: 'Make your page title describe the site', source: 'Live SEO check',
      evidence: `Page title reads "${title || '(none)'}" — too short or generic for search engines to understand the site.`,
      before: 'Visitors and Google see a title that does not say what the site is, so fewer people click through.',
      after: 'Rewrite the page title so it names the site and its topic, like the paste-ready line below.',
      copy: `${brand} — ${topicWords(homepage)} blog [add your niche]`, severity: 3 });
  }
  if (!meta || meta === 'none') {
    probs.push({ theme: 'SEO', title: 'Add a meta description', source: 'Live SEO check',
      evidence: 'No meta description found in the page.',
      before: 'Search results show a random snippet instead of a clear one-line pitch, which lowers clicks.',
      after: 'Add a 1–2 sentence meta description that says what the site offers.',
      copy: `${brand} shares ${topicWords(homepage)} guides and stories [add what makes your posts unique].`, severity: 2 });
  }
  if (liveOk && !h1) {
    probs.push({ theme: 'SEO', title: 'Add a clear main heading (H1)', source: 'Live page scan',
      evidence: 'No main H1 heading found on the rendered page.',
      before: 'Without a clear H1, readers and search engines miss the page’s main topic.',
      after: 'Add one short H1 at the top that states what the page is about.',
      copy: '[Add a one-line heading describing this page]', severity: 2 });
  }

  // Performance (only real INP/LCP/CLS, with provenance + verify + >5s guard)
  if (ps) {
    const bits: string[] = [];
    let needsVerify = false;
    if (ps.inp != null) { const s = (ps.inp / 1000).toFixed(1); if (ps.inp > 500) { bits.push(`INP ${s}s (slow)`); if (ps.inp > 5000) needsVerify = true; } }
    if (ps.lcp != null && ps.lcp > 4000) bits.push(`LCP ${(ps.lcp / 1000).toFixed(1)}s (slow)`);
    if (ps.cls != null && ps.cls > 0.25) bits.push(`layout shifts (${ps.cls.toFixed(2)})`);
    if (bits.length) {
      probs.push({ theme: 'Performance', title: 'Improve Core Web Vitals', source: 'Live speed test',
        evidence: `${bits.join(', ')} on mobile — lab test (Lighthouse). ${needsVerify ? 'INP looks unusually high, needs verification. ' : ''}Verify: ${PSI_LINK(productUrl)}`,
        before: 'Visitors on phones feel the page lag when they tap, so some leave before they buy.',
        after: 'Your page reacts slowly when visitors tap buttons on a phone. Ask your developer to reduce heavy scripts and slow images so taps respond faster.',
        copy: '', severity: 3 });
    }
  }

  // CTA (only if genuinely absent)
  if (liveOk && ctas.length === 0) {
    probs.push({ theme: 'CTA', title: 'Add a clear call-to-action', source: 'Live page scan',
      evidence: 'No clear action button found on the rendered homepage.',
      before: 'Visitors land but have no obvious next step, so many leave without acting.',
      after: 'Add one bold button near the top that says exactly what to do.',
      copy: '[Add a button like “Start” or “Contact” near the top]', severity: 3 });
  }

  // Footer (never "no footer"; describe what's missing)
  const footerHasContact = /contact|about|privacy|terms|work with|hire|email/i.test(footerLinks.join(' '));
  if (footerPresent && !footerHasContact) {
    const base = navLinks.length ? navLinks.slice(0, 4).join(' · ') : 'Home · About';
    probs.push({ theme: 'Footer', title: 'Add contact and legal links to the footer', source: 'Live page scan',
      evidence: 'Footer present but missing contact or privacy/legal links.',
      before: 'Visitors can’t find contact details or legal pages, which lowers trust.',
      after: 'Add contact and privacy links to the footer at the bottom of every page.',
      copy: `${base} · [Privacy Policy] · [Terms of Service]`, severity: 2 });
  } else if (!footerPresent && liveOk) {
    const base = navLinks.length ? navLinks.slice(0, 4).join(' · ') : 'Home · About';
    probs.push({ theme: 'Footer', title: 'Add a footer with navigation', source: 'Live page scan',
      evidence: 'No footer found on the page.',
      before: 'Without a footer, visitors have no reliable way to reach contact or legal pages.',
      after: 'Add a simple footer at the bottom of every page with links to your key pages and legal info.',
      copy: `${base} · [Privacy Policy] · [Terms of Service]`, severity: 1 });
  }

  // Type-specific trust / contact / about (NO testimonials/certs for blog/portfolio)
  const hasContact = /contact|work with me|get in touch|hire|say hi|email me|reach out/i.test(homepage);
  const hasAbout = /about|author|written by|meet |my story|bio/i.test(homepage);
  const hasNewsletter = /subscribe|newsletter|join .*family|email updates|sign up for/i.test(homepage);

  if (siteType === 'blog' || siteType === 'portfolio') {
    if (!hasContact) probs.push({ theme: 'Contact', title: 'Add a clear contact / work-with-me path', source: 'Live page scan',
      evidence: 'No contact or “work with me” link found.', before: 'Readers who want to reach you or collaborate have no obvious way to do it.',
      after: 'Add a visible “Contact” or “Work with me” link in the menu and footer.', copy: '[Add a contact or work-with-me link here]', severity: 2 });
    if (!hasAbout) probs.push({ theme: 'About', title: 'Add an about / author section', source: 'Live page scan',
      evidence: 'No about or author section found.', before: 'Visitors can’t tell who is behind the site, which weakens credibility.',
      after: 'Add a short about page or author bio that says who you are and why you write.', copy: '[Add a 2–3 line author bio here]', severity: 2 });
    if (!hasNewsletter) probs.push({ theme: 'Newsletter', title: 'Add an email signup', source: 'Live page scan',
      evidence: 'No email signup form found.', before: 'You have no way to bring readers back, so each visit is a one-off.',
      after: 'Add a simple email signup near the top of the page so readers can follow you.', copy: '[Add an email signup form near the top]', severity: 1 });
  } else if (siteType === 'local') {
    if (!/tel:|call us|phone/i.test(homepage)) probs.push({ theme: 'CTA', title: 'Make the phone number clickable', source: 'Live page scan', evidence: 'No tap-to-call number found.', before: 'Mobile visitors can’t call with one tap, so you lose leads.', after: 'Add a tappable phone number near the top.', copy: '[Add your real phone number as a tap-to-call link]', severity: 3 });
    if (!/hours|open|closing/i.test(homepage)) probs.push({ theme: 'Trust', title: 'Show opening hours', source: 'Live page scan', evidence: 'No opening hours found.', before: 'Visitors can’t tell if you’re open, so they go elsewhere.', after: 'Display your hours clearly near the top.', copy: '[Add your real opening hours]', severity: 2 });
  } else if (siteType === 'ecommerce') {
    if (!/add to cart|buy now/i.test(homepage)) probs.push({ theme: 'CTA', title: 'Make “Add to cart” obvious', source: 'Live page scan', evidence: 'No clear add-to-cart button found.', before: 'Shoppers can’t see how to buy, so they leave.', after: 'Put a clear “Add to cart” button on product pages.', copy: '[Add an “Add to cart” button]', severity: 3 });
    if (!/shipping|delivery|free ship/i.test(homepage)) probs.push({ theme: 'Trust', title: 'Show shipping before checkout', source: 'Live page scan', evidence: 'No shipping info found.', before: 'Hidden shipping costs cause cart abandonment.', after: 'Show shipping cost or a free-shipping threshold early.', copy: '[Add your real shipping policy]', severity: 2 });
  } else if (siteType === 'saas') {
    if (!/pricing|plans|\$\d/i.test(homepage)) probs.push({ theme: 'Pricing', title: 'Show clear pricing', source: 'Live page scan', evidence: 'No pricing found.', before: 'Buyers leave when they can’t see what it costs.', after: 'Add a simple pricing section.', copy: '[Add your real pricing plans]', severity: 2 });
    if (!/testimonial|logo|case stud|trusted/i.test(homepage)) probs.push({ theme: 'Trust', title: 'Add social proof', source: 'Live page scan', evidence: 'No customer logos or testimonials found.', before: 'New visitors have no reason to believe others use it.', after: 'Add real customer logos or quotes you actually have.', copy: '[Add a real customer quote here]', severity: 2 });
  }
  // NOTE: for blog/portfolio we deliberately DO NOT create a testimonials/certifications fix.

  const top = probs.sort((a, b) => b.severity - a.severity).slice(0, 3);

  const fixes = top.map(p => ({
    theme: p.theme, title: p.title, sources: [p.source], confidence: 1,
    evidence: [p.evidence],
    action: `Fix the ${p.theme.toLowerCase()} issue.`,
    before: cap(p.before, 150), after: cap(p.after, 160), copy_ready: cap(p.copy, 100),
    data_source: 'live-only', site_type: siteType,
  }));

  const plan = {
    engine_version: ENGINE_VERSION, fixes, site_type: siteType, industry_hint: industryHint,
    generated_at: new Date().toISOString(), live_data: liveOk,
    message: top.length === 0 ? (liveOk ? 'No critical issues found — your site looks healthy.' : 'Could not read the page. Check the URL is public and try again.') : undefined,
    debug: { liveOk, title, meta, h1, ctas, navLinks, footerPresent, footerLinks, ps },
  };
  await supabaseAdmin.from('growth_plans').delete().eq('user_id', userId);
  await supabaseAdmin.from('growth_plans').insert({ user_id: userId, plan_data: plan });
  return NextResponse.json(plan);
}