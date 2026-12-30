import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';
import { scrapePageDetailed } from '../../../lib/enrich';

const ENGINE_VERSION = 'v19-blocked-safe';
const PSI = (u: string) => `https://pagespeed.web.dev/analysis?url=${encodeURIComponent(u)}`;
const CTA_RE = /\b(book|call|contact|appointment|whatsapp|buy|sign ?up|get started|start|schedule|reserve|order|quote|estimate|request)\b/i;
const SCAN_LIMIT = 3;
const SCAN_WINDOW_MS = 60 * 60 * 1000;

const STRATEGY: Record<string, string> = {
  'SEO': 'Make the page title, meta description and main heading tell visitors and search engines what the site offers.',
  'Performance': 'Reduce heavy scripts and large images so the page responds quickly when visitors tap on a phone.',
  'CTA': 'Give visitors one obvious next step with a clear, high-contrast button.',
  'Footer': 'Add contact and legal links in the footer so visitors can reach you and trust the site.',
  'Contact': 'Make it easy for visitors to reach you or start a conversation.',
  'About': 'Show who is behind the site so visitors can trust it.',
  'Trust': 'Add genuine proof from real customers or partners.',
  'Pricing': 'Show clear pricing so buyers can decide without friction.',
};

const clean = (s: string) => (s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const normUrl = (u: string) => (u || '').trim().replace(/\/$/, '');

function detectCtas(html: string, markdown: string): string[] {
  const found = new Set<string>();
  (html.match(/<a[^>]*>([\s\S]*?)<\/a>/gi) || []).forEach(m => { const t = clean(m); if (t && t.length <= 50 && CTA_RE.test(t)) found.add(t); });
  (html.match(/<button[^>]*>([\s\S]*?)<\/button>/gi) || []).forEach(m => { const t = clean(m); if (t && t.length <= 50) found.add(t); });
  (markdown.match(/\[([^\]\n]{2,60})\]\([^)]+\)/g) || []).forEach(m => { const t = m.replace(/^\[/, '').replace(/\]\(.*$/, '').trim(); if (t && CTA_RE.test(t)) found.add(t); });
  // Plain-text lines (paste mode): short lines that read like a button.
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

function navLinks(html: string): string[] {
  const block = html.match(/<nav[^>]*>([\s\S]*?)<\/nav>/i) || html.match(/<header[^>]*>([\s\S]*?)<\/header>/i);
  if (!block) return [];
  return [...new Set((block[1].match(/<a[^>]*>([\s\S]*?)<\/a>/gi) || []).map(a => clean(a)).filter(t => t && t.length <= 30))].slice(0, 8);
}

function footerInfo(html: string, pageText: string): { present: boolean; links: string[] } {
  const block = html.match(/<footer[^>]*>([\s\S]*?)<\/footer>/i);
  if (block) return { present: true, links: [...new Set((block[1].match(/<a[^>]*>([\s\S]*?)<\/a>/gi) || []).map(a => clean(a)).filter(Boolean))] };
  const endText = (pageText || '').slice(-1500).toLowerCase();
  const hasContact = /contact|privacy|terms|phone|email|address|hours|whatsapp/i.test(endText);
  if (hasContact) return { present: true, links: ['contact info found at page end'] };
  return { present: false, links: [] };
}

type SiteType = 'blog' | 'ecommerce' | 'saas' | 'portfolio' | 'business';
function detectSiteType(text: string): SiteType {
  const t = ' ' + (text || '').toLowerCase() + ' ';
  const has = (...k: string[]) => k.some(x => t.includes(x));
  if (has('add to cart', 'checkout', 'shopping cart', 'free shipping', 'in stock', 'product', 'buy now', 'shop')) return 'ecommerce';
  if (has('free trial', 'per month', 'per user', 'pricing plans', 'dashboard', 'sign up free', 'log in')) return 'saas';
  if (has('case stud', 'my work', 'portfolio', 'hire me', 'projects', 'clients', 'designer', 'developer')) return 'portfolio';
  if (has('blog', 'travel', 'stories', 'recipes', 'journal', 'newsletter', 'read more', 'posted', 'written by', 'author', 'categories', 'itinerary', 'guide')) return 'blog';
  return 'business';
}

function brandFrom(title: string, h1: string): string {
  const src = (title || h1 || '').split(/[|:–—-]/)[0].replace(/\s+/g, ' ').trim();
  return src.length >= 3 && src.length <= 40 ? src : '';
}

function titleIsVague(title: string): boolean {
  const t = (title || '').trim();
  if (!t) return true;
  if (t.length < 15) return true;
  if (/(^|\W)(namaste|hello|hi|welcome|home|untitled|index of)(\W|$)/i.test(t)) return true;
  return false;
}

async function getLivePageSpeed(url: string) {
  try {
    const key = process.env.PAGESPEED_API_KEY || '';
    const res = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(url)}&strategy=mobile&category=performance&category=seo&category=accessibility${key ? `&key=${key}` : ''}`);
    if (!res.ok) return null;
    const d = await res.json(); const a = d?.lighthouseResult?.audits || {};
    return { inp: a['interaction-to-next-paint']?.numericValue, lcp: a['largest-contentful-paint']?.numericValue, cls: a['cumulative-layout-shift']?.numericValue };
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

type Prob = { theme: string; title: string; source: string; verified: boolean; evidence: string; before: string; after: string; copy: string; severity: number };

// Shared analysis: works for both a live crawl and pasted text.
function analyze(opts: { html: string; markdown: string; metadata: { title: string; description: string }; ps: any; productUrl: string }) {
  const { html, markdown, metadata, ps, productUrl } = opts;
  const title = metadata.title || clean((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '') || clean((markdown.match(/^Title:\s*(.+)$/m) || [])[1] || '');
  const metaDesc = detectMetaDesc(html, metadata);
  const h1 = detectH1(html, markdown);
  const ctas = detectCtas(html, markdown);
  const nav = navLinks(html);
  const readableText = markdown || clean(html);
  const footer = footerInfo(html, readableText);
  const siteType = detectSiteType(readableText);
  const brand = brandFrom(title, h1);
  const metaVerifiable = !!html; // raw HTML present -> we can truly check meta

  const probs: Prob[] = [];

  if (titleIsVague(title)) probs.push({ theme: 'SEO', title: 'Make your page title describe the site', source: 'Live SEO check', verified: true,
    evidence: `Page title reads "${title || '(none)'}" — too short or generic for search engines.`,
    before: 'Visitors and Google see a title that does not say what the site is, so fewer people click through.',
    after: 'Rewrite the page title so it names the site and what it offers.',
    copy: cap(`${brand} — [add what you offer, e.g. family dentistry in City]`, 100), severity: 3 });
  if (!metaDesc && metaVerifiable) probs.push({ theme: 'SEO', title: 'Add a meta description', source: 'Live SEO check', verified: true,
    evidence: 'No meta description found in the page metadata or HTML head.',
    before: 'Search results show a random snippet instead of a clear one-line pitch, which lowers clicks.',
    after: 'Add a 1–2 sentence meta description that says what the site offers.',
    copy: cap(`${h1 || brand} — [add your main services and location]`, 100), severity: 2 });
  if (!h1) probs.push({ theme: 'SEO', title: 'Add a clear main heading (H1)', source: 'Live page scan', verified: true,
    evidence: 'No main H1 heading found in the rendered page or markdown.',
    before: "Without a clear H1, readers and search engines miss the page's main topic.",
    after: 'Add one short H1 at the top that states what the page is about.',
    copy: '[Add a one-line heading describing this page]', severity: 2 });

  if (ps) {
    const bits: string[] = []; let needsVerify = false;
    if (ps.inp != null) { const s = (ps.inp / 1000).toFixed(1); if (ps.inp > 500) { bits.push(`INP ${s}s (slow)`); if (ps.inp > 5000) needsVerify = true; } }
    if (ps.lcp != null && ps.lcp > 4000) bits.push(`LCP ${(ps.lcp / 1000).toFixed(1)}s (slow)`);
    if (ps.cls != null && ps.cls > 0.25) bits.push(`layout shifts (${ps.cls.toFixed(2)})`);
    if (bits.length) probs.push({ theme: 'Performance', title: 'Improve Core Web Vitals', source: 'Live speed test', verified: true,
      evidence: `${bits.join(', ')} on mobile — lab test (Lighthouse). ${needsVerify ? 'INP looks unusually high, needs verification. ' : ''}Verify: ${PSI(productUrl)}`,
      before: 'Visitors on phones feel the page lag when they tap, so some leave before they buy.',
      after: 'Your page reacts slowly when visitors tap buttons on a phone. Ask your developer to reduce heavy scripts and slow images so taps respond faster.',
      copy: '', severity: 3 });
  }

  if (ctas.length === 0) probs.push({ theme: 'CTA', title: 'Add a clear call-to-action', source: 'Live page scan', verified: true,
    evidence: 'No clear action button or link found on the rendered homepage.',
    before: 'Visitors land but have no obvious next step, so many leave without acting.',
    after: 'Add one bold button near the top that says exactly what to do.',
    copy: '[Add a button like "Start" or "Contact" near the top]', severity: 3 });

  const footerHasContact = /contact|about|privacy|terms|work with|email|appointment|location|directions|book/i.test(footer.links.join(' '));
  if (footer.present && !footerHasContact) probs.push({ theme: 'Footer', title: 'Add contact and legal links to the footer', source: 'Live page scan', verified: true,
    evidence: 'Footer present but missing contact or privacy/legal links.',
    before: "Visitors can't find contact details or legal pages, which lowers trust.",
    after: 'Add contact and privacy links to the footer at the bottom of every page.',
    copy: cap(`${nav.length ? nav.slice(0, 4).join(' · ') : 'Home · About'} · [Privacy Policy] · [Terms of Service]`, 100), severity: 2 });
  else if (!footer.present) probs.push({ theme: 'Footer', title: 'Add a footer with navigation', source: 'Live page scan', verified: true,
    evidence: 'No footer found on the page.',
    before: 'Without a footer, visitors have no reliable way to reach contact or legal pages.',
    after: 'Add a simple footer at the bottom of every page with links to your key pages and legal info.',
    copy: cap(`${nav.length ? nav.slice(0, 4).join(' · ') : 'Home · About'} · [Privacy Policy] · [Terms of Service]`, 100), severity: 1 });

  const t = readableText.toLowerCase();
  const hasContact = /contact|work with me|get in touch|hire|say hi|email me|reach out|appointment|book/i.test(t);
  const hasAbout = /about|author|written by|meet |my story|bio|our team|dr\.|doctor|dentist|clinic/i.test(t);

  if (siteType === 'blog' || siteType === 'portfolio') {
    if (!hasContact) probs.push({ theme: 'Contact', title: 'Add a clear contact / work-with-me path', source: 'Live page scan', verified: true, evidence: 'No contact or "work with me" link found.', before: 'Readers who want to reach you or collaborate have no obvious way to do it.', after: 'Add a visible "Contact" or "Work with me" link in the menu and footer.', copy: '[Add a contact or work-with-me link here]', severity: 2 });
    if (!hasAbout) probs.push({ theme: 'About', title: 'Add an about / author section', source: 'Live page scan', verified: true, evidence: 'No about or author section found.', before: "Visitors can't tell who is behind the site, which weakens credibility.", after: 'Add a short about page or author bio that says who you are and why you write.', copy: '[Add a 2–3 line author bio here]', severity: 2 });
  } else if (siteType === 'business') {
    if (!/tel:|call us|phone|whatsapp/i.test(t)) probs.push({ theme: 'CTA', title: 'Make the phone number clickable', source: 'Live page scan', verified: true, evidence: 'No tap-to-call number found.', before: "Mobile visitors can't call with one tap, so you lose leads.", after: 'Add a tappable phone number near the top.', copy: '[Add your real phone number as a tap-to-call link]', severity: 3 });
    if (!/hours|open|closing|monday/i.test(t)) probs.push({ theme: 'Trust', title: 'Show opening hours', source: 'Live page scan', verified: true, evidence: 'No opening hours found.', before: "Visitors can't tell if you're open, so they go elsewhere.", after: 'Display your hours clearly near the top.', copy: '[Add your real opening hours]', severity: 2 });
    if (!hasAbout) probs.push({ theme: 'About', title: 'Add an about section', source: 'Live page scan', verified: true, evidence: 'No about section found.', before: "Visitors can't tell who runs the business, which weakens trust.", after: 'Add a short about section that says who you are and what you do.', copy: '[Add a 2–3 line about section here]', severity: 2 });
  } else if (siteType === 'ecommerce') {
    if (!/add to cart|buy now/i.test(t)) probs.push({ theme: 'CTA', title: 'Make "Add to cart" obvious', source: 'Live page scan', verified: true, evidence: 'No clear add-to-cart button found.', before: "Shoppers can't see how to buy, so they leave.", after: 'Put a clear "Add to cart" button on product pages.', copy: '[Add an "Add to cart" button]', severity: 3 });
    if (!/shipping|delivery|free ship/i.test(t)) probs.push({ theme: 'Trust', title: 'Show shipping before checkout', source: 'Live page scan', verified: true, evidence: 'No shipping info found.', before: 'Hidden shipping costs cause cart abandonment.', after: 'Show shipping cost or a free-shipping threshold early.', copy: '[Add your real shipping policy]', severity: 2 });
  } else if (siteType === 'saas') {
    if (!/pricing|plans|\$\d/i.test(t)) probs.push({ theme: 'Pricing', title: 'Show clear pricing', source: 'Live page scan', verified: true, evidence: 'No pricing found.', before: "Buyers leave when they can't see what it costs.", after: 'Add a simple pricing section.', copy: '[Add your real pricing plans]', severity: 2 });
  }

  const top = probs.sort((a, b) => b.severity - a.severity).slice(0, 3);
  const fixes = top.map(p => ({
    theme: p.theme, title: p.title, sources: [p.source], verified: p.verified, confidence: 1,
    evidence: [p.evidence],
    action: STRATEGY[p.theme] || `Fix the ${p.theme.toLowerCase()} issue.`,
    before: cap(p.before, 150), after: cap(p.after, 160), copy_ready: isInstructionOnly(p.copy) ? '' : cap(p.copy, 100),
    data_source: 'live-only', site_type: siteType,
  }));

  return { fixes, siteType, debug: { titleRead: title || '(none)', metaRead: metaDesc || '(none)', h1Read: h1 || '(none)', ctas, footer, nav, metaVerifiable } };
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

  // 🔥 Rule 3: paste-text path — run checks on user-provided text, no network, no rate limit.
  if (pastedText) {
    if (isBlockedLocal(pastedText)) {
      return NextResponse.json({ engine_version: ENGINE_VERSION, fixes: [], read_failed: true, blocked: true,
        message: "That pasted text looks like a bot-verification page, not your homepage. Paste the visible text of your real homepage instead.",
        generated_at: new Date().toISOString(), debug: { status: 'blocked', reader: 'paste', error: 'bot-challenge' } });
    }
    const { fixes, siteType, debug } = analyze({ html: '', markdown: pastedText, metadata: { title: '', description: '' }, ps: null, productUrl: '' });
    const plan = { engine_version: ENGINE_VERSION, fixes, site_type: siteType, generated_at: new Date().toISOString(), live_data: true, mode: 'pasted',
      message: fixes.length === 0 ? 'No critical issues found in the text you pasted.' : undefined,
      debug: { status: 'ok', reader: 'paste', error: null, ...debug } };
    await supabaseAdmin.from('growth_plans').delete().eq('user_id', userId);
    await supabaseAdmin.from('growth_plans').insert({ user_id: userId, plan_data: plan });
    return NextResponse.json(plan);
  }

  let productUrl = body.url || '';
  let industryHint = 'generic';
  if (!productUrl) {
    const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url, industry').eq('user_id', userId).single();
    productUrl = onboarding?.product_url || ''; industryHint = onboarding?.industry || 'generic';
  }
  if (!productUrl) return NextResponse.json({ error: 'No URL found.' }, { status: 400 });
  const keyUrl = normUrl(productUrl);

  // 🔥 Rule 4: rate limit — 3 crawl scans per website per hour.
  let rateLimited = false;
  try {
    const since = new Date(Date.now() - SCAN_WINDOW_MS).toISOString();
    const { count } = await supabaseAdmin.from('scan_log').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('target_url', keyUrl).gte('created_at', since);
    if ((count || 0) >= SCAN_LIMIT) rateLimited = true;
  } catch (e: any) {
    console.warn('scan_log missing or error:', e?.message);
  }
  if (rateLimited) {
    return NextResponse.json({ engine_version: ENGINE_VERSION, fixes: [], read_failed: true, rate_limited: true,
      message: "You've scanned this website 3 times in the last hour. Wait a bit, or paste your page text below to run checks now.",
      generated_at: new Date().toISOString(), debug: { status: 'failed', reader: 'none', error: 'rate-limited' } });
  }
  // Log the attempt (so retries can't bypass the limit).
  try { await supabaseAdmin.from('scan_log').insert({ user_id: userId, target_url: keyUrl, created_at: new Date().toISOString() }); } catch (e: any) { console.warn('scan_log insert failed:', e?.message); }

  const home = await scrapePageDetailed(productUrl).catch(() => ({ html: '', markdown: '', metadata: { title: '', description: '' }, ok: false, status: 'failed', textLen: 0, totalChars: 0, truncated: false, last300: '', source: 'none', httpStatus: null, error: 'scrape threw', readerBreakdown: {} }));

  // 🔥 Rule 2: blocked -> clear message, zero fixes, no leaked title/H1.
  if (home.status === 'blocked') {
    const plan = { engine_version: ENGINE_VERSION, fixes: [], read_failed: true, blocked: true,
      message: "This website asked our tool to verify it's human, so we can't read it right now. Try again in a few minutes, or paste your page text below.",
      generated_at: new Date().toISOString(),
      debug: { status: 'blocked', reader: home.source, error: 'bot-challenge', httpStatus: home.httpStatus, readerBreakdown: home.readerBreakdown } };
    await supabaseAdmin.from('growth_plans').delete().eq('user_id', userId);
    await supabaseAdmin.from('growth_plans').insert({ user_id: userId, plan_data: plan });
    return NextResponse.json(plan);
  }

  if (!home.ok) {
    const plan = { engine_version: ENGINE_VERSION, fixes: [], read_failed: true,
      message: "We could not read this website fully, so we can't check it yet. Please try again or check the address.",
      generated_at: new Date().toISOString(),
      debug: { status: 'failed', reader: home.source, error: home.error || (home.textLen < 800 ? 'thin content' : 'no title and no heading found'), httpStatus: home.httpStatus, charsRead: home.textLen, totalChars: home.totalChars, truncated: home.truncated, last300: home.last300, readerBreakdown: home.readerBreakdown } };
    await supabaseAdmin.from('growth_plans').delete().eq('user_id', userId);
    await supabaseAdmin.from('growth_plans').insert({ user_id: userId, plan_data: plan });
    return NextResponse.json(plan);
  }

  const ps = await getLivePageSpeed(productUrl);
  const { fixes, siteType, debug } = analyze({ html: home.html, markdown: home.markdown, metadata: home.metadata, ps, productUrl });

  const plan = { engine_version: ENGINE_VERSION, fixes, site_type: siteType, industry_hint: industryHint, generated_at: new Date().toISOString(), live_data: true,
    message: fixes.length === 0 ? 'No critical issues found — your site looks healthy.' : undefined,
    debug: { status: 'ok', reader: home.source, error: null, httpStatus: home.httpStatus, charsRead: home.textLen, totalChars: home.totalChars, truncated: home.truncated, last300: home.last300, readerBreakdown: home.readerBreakdown, ...debug } };
  await supabaseAdmin.from('growth_plans').delete().eq('user_id', userId);
  await supabaseAdmin.from('growth_plans').insert({ user_id: userId, plan_data: plan });
  return NextResponse.json(plan);
}

// local mirror of the bot check for pasted text
const BOT_CHALLENGE = /checking your browser|just a moment|verify you are human|attention required|access denied|enable javascript and cookies|captcha|cf-chl|_cf_chl|are you a robot/i;
function isBlockedLocal(s: string): boolean { return BOT_CHALLENGE.test((s || '').slice(0, 600)); }