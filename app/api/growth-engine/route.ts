import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';
import { scrapePageDetailed } from '../../../lib/enrich';

const ENGINE_VERSION = 'v21-cwv-precise';
const PSI = (u: string) => `https://pagespeed.web.dev/analysis?url=${encodeURIComponent(u)}`;
const CTA_RE = /\b(book|call|contact|appointment|whatsapp|buy|sign ?up|get started|start|schedule|reserve|order|quote|estimate|request)\b/i;
const SCAN_LIMIT = 3;
const SCAN_WINDOW_MS = 60 * 60 * 1000;
const BOT_CHALLENGE = /checking your browser|just a moment|verify you are human|attention required|access denied|enable javascript and cookies|captcha|cf-chl|_cf_chl|are you a robot/i;

const clean = (s: string) => (s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const normUrl = (u: string) => (u || '').trim().replace(/\/$/, '');
const isBlockedLocal = (s: string) => BOT_CHALLENGE.test((s || '').slice(0, 600));

function detectCtas(html: string, markdown: string): string[] {
  const found = new Set<string>();
  (html.match(/<a[^>]*>([\s\S]*?)<\/a>/gi) || []).forEach(m => { const t = clean(m); if (t && t.length <= 50 && CTA_RE.test(t)) found.add(t); });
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
  if (links.length === 0) markdown.split(/\n+/).forEach(l => { const t = l.replace(/^#+\s*/, '').replace(/[*_]/g, '').trim(); if (t && t.length <= 30 && /^[A-Z][a-z]+(\s+[A-Z][a-z]+){0,2}$/.test(t)) links.push(t); });
  return [...new Set(links)].slice(0, 10);
}
function footerInfo(html: string, pageText: string): { elementPresent: boolean; textHasFooter: boolean; links: string[] } {
  const block = html.match(/<footer[^>]*>([\s\S]*?)<\/footer>/i);
  const links = block ? [...new Set((block[1].match(/<a[^>]*>([\s\S]*?)<\/a>/gi) || []).map(a => clean(a)).filter(Boolean))] : [];
  const end = (pageText || '').slice(-1500).toLowerCase();
  const textHasFooter = /©|copyright|privacy|terms of service|terms &|contact us|follow us|all rights reserved/.test(end);
  return { elementPresent: !!block, textHasFooter, links };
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
function findBrand(markdown: string, nav: string[]): string {
  const phrases = (markdown.match(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,3}\b/g) || []);
  const counts: Record<string, number> = {};
  phrases.forEach(p => { const k = p.trim(); if (k.length <= 40) counts[k] = (counts[k] || 0) + 1; });
  nav.forEach(n => { if (/^[A-Z][a-z]+(\s+[A-Z][a-z]+){1,3}$/.test(n)) counts[n] = (counts[n] || 0) + 2; });
  const weak = /^(namaste|hello|hi|welcome|home|untitled)$/i;
  const ranked = Object.entries(counts).filter(([k]) => !weak.test(k) && k.split(' ').length >= 2).sort((a, b) => b[1] - a[1]);
  return ranked.length ? ranked[0][0] : '';
}
function findTopic(nav: string[], text: string): string {
  const navTopic = nav.find(n => /(travel|food|tech|fitness|adventure|lifestyle|budget|trek|guide|stories|recipes) (blog|site|guide|magazine)/i.test(n));
  if (navTopic) return navTopic;
  const m = text.match(/([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+(Travel|Food|Tech|Fitness|Adventure|Lifestyle)\s+(Blog|Guide|Magazine|Site)/i);
  if (m) return `${m[1]} ${m[2]} ${m[3]}`;
  const m2 = text.match(/\b(Nepal|India|Asia|Europe|World)\s+(Travel|Adventure|Food|Tech)\b/i);
  if (m2) return `${m2[1]} ${m2[2]}`;
  return '';
}
const PLACEHOLDER: Record<SiteType, string> = {
  blog: '[what you cover, e.g. Nepal trek guides]',
  business: '[your main treatments and city]',
  ecommerce: '[your top products and shipping info]',
  saas: "[what it does and who it's for]",
  portfolio: '[what you create and for whom]',
};
function titleIsVague(title: string): boolean {
  const t = (title || '').trim();
  if (!t) return true;
  if (t.length < 15) return true;
  if (/(^|\W)(namaste|hello|hi|welcome|home|untitled|index of)(\W|$)/i.test(t)) return true;
  return false;
}

// 🔥 Rule 3: official PSI API, read BOTH lab (lighthouseResult) and real-users (loadingExperience).
async function getLivePageSpeed(url: string) {
  try {
    const key = process.env.PAGESPEED_API_KEY || '';
    const res = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(url)}&strategy=mobile&category=performance&category=seo&category=accessibility${key ? `&key=${key}` : ''}`);
    if (!res.ok) return null;
    const d = await res.json();
    const a = d?.lighthouseResult?.audits || {};
    const le = d?.loadingExperience?.metrics || {};
    const lab = {
      inp: a['interaction-to-next-paint']?.numericValue,
      lcp: a['largest-contentful-paint']?.numericValue,
      cls: a['cumulative-layout-shift']?.numericValue,
    };
    const field: Record<string, { value: number | null; category: string }> = {
      inp: { value: le['INP']?.percentile ?? null, category: le['INP']?.category || '' },
      lcp: { value: le['LCP']?.percentile ?? null, category: le['LCP']?.category || '' },
      cls: { value: le['CLS']?.percentile ?? null, category: le['CLS']?.category || '' },
    };
    return { lab, field };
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

type Prob = { theme: string; title: string; source: string; evidence: string; before: string; after: string; copy: string; strategy: string; psUrl?: string; severity: number };

function analyze(opts: { html: string; markdown: string; metadata: { title: string; description: string }; ps: any; productUrl: string }) {
  const { html, markdown, metadata, ps, productUrl } = opts;
  const title = metadata.title || clean((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '') || clean((markdown.match(/^Title:\s*(.+)$/m) || [])[1] || '');
  const metaDesc = detectMetaDesc(html, metadata);
  const h1 = detectH1(html, markdown);
  const ctas = detectCtas(html, markdown);
  const readableText = markdown || clean(html);
  const nav = navLinks(html, markdown);
  const footer = footerInfo(html, readableText);
  const siteType = detectSiteType(readableText);
  const brand = findBrand(markdown, nav);
  const topic = findTopic(nav, readableText);
  const ph = PLACEHOLDER[siteType];
  const metaVerifiable = !!html;

  const probs: Prob[] = [];

  if (titleIsVague(title)) probs.push({ theme: 'SEO', title: 'Make your page title describe the site', source: 'Live SEO check',
    evidence: `Page title reads "${title || '(none)'}" — too short or generic for search engines.`,
    before: 'Visitors and Google see a title that does not say what the site is, so fewer people click through.',
    after: 'Rewrite the page title so it names the site and what it offers.',
    copy: cap(`${brand || '[your site name]'} | ${topic || ph}`, 100),
    strategy: 'Write a page title that names the site and its topic so search results and visitors understand it at a glance.', severity: 3 });
  if (!metaDesc && metaVerifiable) probs.push({ theme: 'SEO', title: 'Add a meta description', source: 'Live SEO check',
    evidence: 'No meta description found in the page metadata or HTML head.',
    before: 'Search results show a random snippet instead of a clear one-line pitch, which lowers clicks.',
    after: 'Add a 1–2 sentence meta description that says what the site offers.',
    copy: cap(`${brand || '[your site name]'} — ${topic || ph}`, 100),
    strategy: 'Add a one-line meta description so Google shows a clear pitch instead of a random snippet.', severity: 2 });
  if (!h1) probs.push({ theme: 'SEO', title: 'Add a clear main heading (H1)', source: 'Live page scan',
    evidence: 'No main H1 heading found in the rendered page or markdown.',
    before: "Without a clear H1, readers and search engines miss the page's main topic.",
    after: 'Add one short H1 at the top that states what the page is about.',
    copy: '[Add a one-line heading describing this page]',
    strategy: 'Give the page one clear main heading that states what it is about.', severity: 2 });

  // 🔥 Rules 1–3: precise CWV card. Only report metrics that exist in the API response.
  if (ps) {
    const lab = ps.lab || {}; const field = ps.field || {};
    const fmtSec = (ms: number) => (ms / 1000).toFixed(1);
    const fmtCls = (v: number) => v.toFixed(2);
    type M = { key: 'cls' | 'lcp' | 'inp'; label: string; labVal: string | null; labPoor: boolean; fieldVal: string | null; fieldPoor: boolean; hasField: boolean };
    const metrics: M[] = [];
    // CLS
    if (lab.cls != null || field.cls?.value != null) {
      const labVal = lab.cls != null ? fmtCls(lab.cls) : null;
      const labPoor = lab.cls != null && lab.cls > 0.25;
      const hasField = field.cls?.value != null && field.cls.category !== 'UNKNOWN';
      const fieldVal = hasField ? fmtCls(field.cls.value!) : null;
      const fieldPoor = hasField && field.cls.category === 'POOR';
      metrics.push({ key: 'cls', label: 'Layout shifts (CLS)', labVal, labPoor, fieldVal, fieldPoor, hasField });
    }
    // LCP
    if (lab.lcp != null || field.lcp?.value != null) {
      const labVal = lab.lcp != null ? fmtSec(lab.lcp) + 's' : null;
      const labPoor = lab.lcp != null && lab.lcp > 4000;
      const hasField = field.lcp?.value != null && field.lcp.category !== 'UNKNOWN';
      const fieldVal = hasField ? fmtSec(field.lcp.value!) + 's' : null;
      const fieldPoor = hasField && field.lcp.category === 'POOR';
      metrics.push({ key: 'lcp', label: 'Main content load (LCP)', labVal, labPoor, fieldVal, fieldPoor, hasField });
    }
    // INP
    if (lab.inp != null || field.inp?.value != null) {
      const labVal = lab.inp != null ? fmtSec(lab.inp) + 's' : null;
      const labPoor = lab.inp != null && lab.inp > 500;
      const hasField = field.inp?.value != null && field.inp.category !== 'UNKNOWN';
      const fieldVal = hasField ? fmtSec(field.inp.value!) + 's' : null;
      const fieldPoor = hasField && field.inp.category === 'POOR';
      metrics.push({ key: 'inp', label: 'Tap response (INP)', labVal, labPoor, fieldVal, fieldPoor, hasField });
    }

    const failing = metrics.filter(m => m.labPoor || m.fieldPoor);
    if (failing.length) {
      const keys = failing.map(m => m.key);
      // 🔥 Rule 2: name the card after the real failing metric.
      let title = 'Improve Core Web Vitals';
      if (keys.length === 1) {
        if (keys[0] === 'cls') title = 'Stop your page jumping around while it loads';
        else if (keys[0] === 'lcp') title = 'Make your main content load faster';
        else if (keys[0] === 'inp') title = 'Make buttons respond faster';
      }
      // before/after/strategy matched to the failing set.
      let before = '', after = '', strategy = '';
      if (keys.length === 1 && keys[0] === 'cls') {
        before = 'Parts of your page jump around while it loads, so visitors mis-tap or lose their place.';
        after = 'Ask your developer to set fixed sizes for images, ads and fonts so the layout stops shifting.';
        strategy = 'Set fixed sizes for images, ads and fonts so the layout stops jumping while the page loads.';
      } else if (keys.length === 1 && keys[0] === 'lcp') {
        before = 'The main content takes too long to appear, so visitors bounce before they see it.';
        after = 'Ask your developer to load the main content and images faster so visitors see the page sooner.';
        strategy = 'Load the main content faster so visitors see it sooner.';
      } else if (keys.length === 1 && keys[0] === 'inp') {
        before = 'Visitors on phones feel the page lag when they tap, so some leave before they act.';
        after = 'Your page reacts slowly when visitors tap buttons on a phone. Ask your developer to reduce heavy scripts and slow images so taps respond faster.';
        strategy = 'Cut heavy scripts so taps respond quickly on phones.';
      } else {
        before = 'The page is slow to load and react on phones, so some visitors leave.';
        after = 'Ask your developer to reduce heavy scripts, slow images and layout jumps.';
        strategy = 'Make the page load and respond faster on mobile.';
      }
      // 🔥 Rule 1: build a clean evidence line, trimmed, no trailing space.
      const frags = failing.map(m => {
        const parts: string[] = [];
        if (m.labVal != null) parts.push(`Google lab test: ${m.labVal}`);
        if (m.fieldVal != null) parts.push(`real visitors (last 28 days): ${m.fieldVal}`);
        else if (m.labVal != null) parts.push('real-visitor data not available');
        return `${m.label} — ${parts.join(', ')}`;
      });
      const evidence = frags.join('; ').trim();
      probs.push({ theme: 'Performance', title, source: 'Live speed test', evidence, before, after, copy: '', psUrl: PSI(productUrl), strategy, severity: 3 });
    }
  }

  if (ctas.length === 0) probs.push({ theme: 'CTA', title: 'Add a clear call-to-action', source: 'Live page scan',
    evidence: 'No clear action button or link found on the rendered homepage.',
    before: 'Visitors land but have no obvious next step, so many leave without acting.',
    after: 'Add one bold button near the top that says exactly what to do.',
    copy: '[Add a button like "Start" or "Contact" near the top]',
    strategy: 'Add one obvious, high-contrast button near the top that says what to do.', severity: 3 });

  const footerHasContact = /contact|about|privacy|terms|work with|email|appointment|location|directions|book/i.test(footer.links.join(' '));
  let footerStatus: 'yes' | 'no' | 'could not check' = 'could not check';
  if (footer.elementPresent || footer.textHasFooter) {
    footerStatus = 'yes';
    if (!footerHasContact) probs.push({ theme: 'Footer', title: 'Add contact and legal links to the footer', source: 'Live page scan',
      evidence: 'Footer present but missing contact or privacy/legal links.',
      before: "Visitors can't find contact details or legal pages, which lowers trust.",
      after: 'Add contact and privacy links to the footer at the bottom of every page.',
      copy: cap(`${nav.length ? nav.slice(0, 4).join(' · ') : 'Home · About'} · [Privacy Policy] · [Terms of Service]`, 100),
      strategy: 'Add contact and legal links in the footer so visitors can reach you and trust the site.', severity: 2 });
  } else {
    footerStatus = 'no';
  }

  const t = readableText.toLowerCase();
  const hasContact = /contact|work with me|get in touch|hire|say hi|email me|reach out|appointment|book/i.test(t);
  const hasAbout = /about|author|written by|meet |my story|bio|our team|dr\.|doctor|dentist|clinic/i.test(t);

  if (siteType === 'blog' || siteType === 'portfolio') {
    if (!hasContact) probs.push({ theme: 'Contact', title: 'Add a clear contact / work-with-me path', source: 'Live page scan', evidence: 'No contact or "work with me" link found.', before: 'Readers who want to reach you or collaborate have no obvious way to do it.', after: 'Add a visible "Contact" or "Work with me" link in the menu and footer.', copy: '[Add a contact or work-with-me link here]', strategy: 'Make it easy for readers to reach you or start a conversation.', severity: 2 });
    if (!hasAbout) probs.push({ theme: 'About', title: 'Add an about / author section', source: 'Live page scan', evidence: 'No about or author section found.', before: "Visitors can't tell who is behind the site, which weakens credibility.", after: 'Add a short about page or author bio that says who you are and why you write.', copy: '[Add a 2–3 line author bio here]', strategy: 'Show who is behind the site so readers can trust it.', severity: 2 });
  } else if (siteType === 'business') {
    if (!/tel:|call us|phone|whatsapp/i.test(t)) probs.push({ theme: 'CTA', title: 'Make the phone number clickable', source: 'Live page scan', evidence: 'No tap-to-call number found.', before: "Mobile visitors can't call with one tap, so you lose leads.", after: 'Add a tappable phone number near the top.', copy: '[Add your real phone number as a tap-to-call link]', strategy: 'Give visitors one tap to call you.', severity: 3 });
    if (!/hours|open|closing|monday/i.test(t)) probs.push({ theme: 'Trust', title: 'Show opening hours', source: 'Live page scan', evidence: 'No opening hours found.', before: "Visitors can't tell if you're open, so they go elsewhere.", after: 'Display your hours clearly near the top.', copy: '[Add your real opening hours]', strategy: 'Show when you are open so visitors can plan to reach you.', severity: 2 });
    if (!hasAbout) probs.push({ theme: 'About', title: 'Add an about section', source: 'Live page scan', evidence: 'No about section found.', before: "Visitors can't tell who runs the business, which weakens trust.", after: 'Add a short about section that says who you are and what you do.', copy: '[Add a 2–3 line about section here]', strategy: 'Show who runs the business so visitors trust it.', severity: 2 });
  } else if (siteType === 'ecommerce') {
    if (!/add to cart|buy now/i.test(t)) probs.push({ theme: 'CTA', title: 'Make "Add to cart" obvious', source: 'Live page scan', evidence: 'No clear add-to-cart button found.', before: "Shoppers can't see how to buy, so they leave.", after: 'Put a clear "Add to cart" button on product pages.', copy: '[Add an "Add to cart" button]', strategy: 'Make the buy step obvious on product pages.', severity: 3 });
    if (!/shipping|delivery|free ship/i.test(t)) probs.push({ theme: 'Trust', title: 'Show shipping before checkout', source: 'Live page scan', evidence: 'No shipping info found.', before: 'Hidden shipping costs cause cart abandonment.', after: 'Show shipping cost or a free-shipping threshold early.', copy: '[Add your real shipping policy]', strategy: 'Show shipping cost early so buyers are not surprised at checkout.', severity: 2 });
  } else if (siteType === 'saas') {
    if (!/pricing|plans|\$\d/i.test(t)) probs.push({ theme: 'Pricing', title: 'Show clear pricing', source: 'Live page scan', evidence: 'No pricing found.', before: "Buyers leave when they can't see what it costs.", after: 'Add a simple pricing section.', copy: '[Add your real pricing plans]', strategy: 'Show clear pricing so buyers can decide without friction.', severity: 2 });
  }

  const top = probs.sort((a, b) => b.severity - a.severity).slice(0, 3);
  const fixes = top.map(p => ({
    theme: p.theme, title: p.title, sources: [p.source], confidence: 1, evidence: [p.evidence],
    action: p.strategy, before: cap(p.before, 150), after: cap(p.after, 160),
    copy_ready: isInstructionOnly(p.copy) ? '' : cap(p.copy, 100),
    psUrl: p.psUrl || '', data_source: 'live-only', site_type: siteType,
  }));

  return { fixes, siteType, footerStatus, debug: { titleRead: title || '(none)', metaRead: metaDesc || '(none)', h1Read: h1 || '(none)', brand, topic, ctas, nav, footerStatus, metaVerifiable } };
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

  if (pastedText) {
    if (isBlockedLocal(pastedText)) return NextResponse.json({ engine_version: ENGINE_VERSION, fixes: [], read_failed: true, blocked: true, message: "That pasted text looks like a bot-verification page, not your homepage. Paste the visible text of your real homepage instead.", generated_at: new Date().toISOString(), debug: { status: 'blocked', reader: 'paste', error: 'bot-challenge', footerStatus: 'could not check' } });
    const { fixes, siteType, debug } = analyze({ html: '', markdown: pastedText, metadata: { title: '', description: '' }, ps: null, productUrl: '' });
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
  const { fixes, siteType, footerStatus, debug } = analyze({ html: home.html, markdown: home.markdown, metadata: home.metadata, ps, productUrl });
  const plan = { engine_version: ENGINE_VERSION, fixes, site_type: siteType, industry_hint: industryHint, generated_at: new Date().toISOString(), live_data: true, message: fixes.length === 0 ? 'No critical issues found — your site looks healthy.' : undefined, debug: { status: 'ok', reader: home.source, error: null, httpStatus: home.httpStatus, charsRead: home.textLen, totalChars: home.totalChars, truncated: home.truncated, last300: home.last300, footerStatus, readerBreakdown: (home as any).readerBreakdown, ...debug } };
  await supabaseAdmin.from('growth_plans').delete().eq('user_id', userId); await supabaseAdmin.from('growth_plans').insert({ user_id: userId, plan_data: plan });
  return NextResponse.json(plan);
}