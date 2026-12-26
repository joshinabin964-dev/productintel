import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';
import { scrapePage, searchWeb, crawlKeyPages } from '../../../lib/enrich';

const ENGINE_VERSION = 'v4-oss';
const AFTER_MAX = 140;
const COPY_READY_MAX = 100; // 🔥 NEW: cap for the paste-ready element

const THEME_KEYWORDS: Record<string, string[]> = {
  'CTA': ['button', 'cta', 'call to action', 'click', 'link', 'action', 'subscribe', 'book', 'contact'],
  'Trust': ['trust', 'badge', 'testimonial', 'review', 'security', 'certification', 'logo', 'guarantee'],
  'Speed': ['speed', 'load', 'performance', 'lcp', 'slow', 'optimize', 'image size', 'render'],
  'Pricing': ['price', 'cost', 'expensive', 'plan', 'subscription', 'fee', 'billing'],
  'Mobile': ['mobile', 'responsive', 'phone', 'tablet', 'viewport', 'tap target'],
  'Checkout': ['checkout', 'cart', 'payment', 'buy', 'purchase', 'form', 'shipping'],
  'SEO': ['seo', 'meta', 'title', 'description', 'h1', 'heading', 'keyword', 'alt text'],
  'Content': ['content', 'copy', 'text', 'read', 'blog', 'article', 'typo']
};

// 🔥 INDUSTRY LENS (fix-focused): tells the AI what a GOOD fix looks like per vertical.
function industryLens(industry: string): string {
  if (industry === 'local') {
    return `This is a LOCAL SERVICE business (dentist, plumber, gym, restaurant, clinic).
A good fix here talks about: tap-to-call phone number, visible hours + address + map, a SHORT booking/contact form, thumb-friendly CTAs. Do NOT suggest a SaaS pricing table or feature grid — that's wrong for this business.`;
  }
  if (industry === 'ecommerce') {
    return `This is an E-COMMERCE store (Shopify, WooCommerce).
A good fix here talks about: visible "Add to Cart" above the fold, shipping/free-shipping shown BEFORE checkout, trust badges near the buy button, product reviews. Do NOT suggest blog/SEO content depth — e-com buyers care about the cart.`;
  }
  if (industry === 'saas') {
    return `This is a SAAS / TECH product.
A good fix here talks about: a one-line value proposition, transparent pricing, social proof (logos/testimonials), an action-oriented CTA. Standard SaaS conversion rules apply.`;
  }
  return `This is a GENERIC website. Use standard conversion best practices: clear H1, visible CTA, trust signals, complete footer.`;
}

function findTheme(text: string): string {
  if (!text) return 'General';
  const lower = text.toLowerCase();
  for (const [theme, keywords] of Object.entries(THEME_KEYWORDS)) {
    if (keywords.some(k => lower.includes(k))) return theme;
  }
  return 'General';
}

function stripLeak(s: string): string {
  return (s || '').replace(/^(ACTION|BEFORE|AFTER|COPY_READY)\s*:\s*/i, '').replace(/```/g, '').trim();
}

function capSentence(s: string, max = AFTER_MAX): string {
  const t = stripLeak(s);
  if (!t) return '';
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const last = Math.max(cut.lastIndexOf('.'), cut.lastIndexOf('!'), cut.lastIndexOf('?'));
  return last > 40 ? cut.slice(0, last + 1) : cut.replace(/\s+\S*$/, '') + '…';
}

function parseJsonFix(content: string) {
  try {
    const t = (content || '').replace(/```json/gi, '').replace(/```/g, '').trim();
    const j = JSON.parse(t);
    return { action: j.action || '', before: j.before || '', after: j.after || '', copy_ready: j.copy_ready || '' };
  } catch { return { action: '', before: '', after: '', copy_ready: '' }; }
}

async function callGroq(prompt: string) {
  const models = ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'];
  for (const model of models) {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.3,
          max_tokens: 700, // 🔥 bumped slightly so the extra copy_ready field isn't truncated
          response_format: { type: 'json_object' },
        }),
      });
      const data = await res.json();
      if (data.error) { console.error('Groq error', model, data.error); continue; }
      const c = data?.choices?.[0]?.message?.content;
      if (!c) continue;
      return parseJsonFix(c);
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

  const { data: audit } = await supabaseAdmin.from('website_audits').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(1).single();
  const { data: sim } = await supabaseAdmin.from('simulations').select('*').eq('user_id', userId).eq('status', 'completed').order('created_at', { ascending: false }).limit(1).single();
  const { data: spy } = await supabaseAdmin.from('competitor_analyses').select('*').eq('user_id', userId).eq('status', 'completed').order('created_at', { ascending: false }).limit(1).single();
  const { data: review } = await supabaseAdmin.from('competitor_analyses').select('*').eq('user_id', userId).not('review_analysis', 'is', null).order('created_at', { ascending: false }).limit(1).single();

  // 🔥 FETCH INDUSTRY from onboarding (the switch we wired)
  const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url, industry').eq('user_id', userId).single();
  const productUrl = onboarding?.product_url || '';
  const industry = onboarding?.industry || 'generic';
  const brand = productUrl.replace(/^https?:\/\//, '').split('/')[0] || 'this product';

  // 🔥 SMART MULTI-PAGE CRAWL (now industry-aware)
  const multiPageData = await crawlKeyPages(productUrl, industry).catch(() => '');
  const web = await searchWeb(`${brand} official site pricing features reviews`, 3).catch(() => '');
  
  // Parse the multi-page data into a map for easy access
  const pages: Record<string, string> = {};
  if (multiPageData) {
    const sections = multiPageData.split('--- ');
    sections.forEach(sec => {
      const match = sec.match(/^([A-Z]+) \(([^)]+)\) ---\n([\s\S]*)/);
      if (match) pages[match[1]] = match[3].trim();
    });
  }
  const liveOk = Object.keys(pages).length > 0;
  console.log('growth-engine live pages:', Object.keys(pages), 'industry:', industry);

  // findings used ONLY to rank which themes matter
  const findings: { theme: string; source: string; quote: string; severity: number }[] = [];
  if (audit?.audit_data?.findings) audit.audit_data.findings.forEach((f: any) => findings.push({ theme: findTheme(f.category + ' ' + f.finding), source: 'Audit', quote: f.finding, severity: f.risk === 'Critical' ? 3 : f.risk === 'High' ? 2 : 1 }));
  if (sim?.segment_results) sim.segment_results.filter((s: any) => s.hostile).forEach((s: any) => findings.push({ theme: findTheme(s.objection), source: 'Simulator', quote: `${s.tribe}: ${s.objection}`, severity: 3 }));
  if (spy?.analysis?.fatal_flaws) spy.analysis.fatal_flaws.forEach((f: string) => findings.push({ theme: findTheme(f), source: 'Spy', quote: f, severity: 2 }));
  if (review?.review_analysis?.what_users_hate) review.review_analysis.what_users_hate.forEach((h: any) => findings.push({ theme: findTheme(typeof h === 'string' ? h : h.text), source: 'Reviews', quote: typeof h === 'string' ? h : h.text, severity: 2 }));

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

  if (rankedThemes.length === 0) return NextResponse.json({ error: 'No findings yet. Run an Audit, Simulator, Spy, or Review first.' }, { status: 400 });

  // 🔥 SMART CONTEXT: Feed the AI only the pages relevant to the specific theme (industry-aware)
  function getThemeContext(theme: string): string {
    let relevant = [];
    
    // Industry-aware page mapping
    if (industry === 'local') {
      if (theme === 'CTA' || theme === 'Mobile') {
        if (pages.CONTACT) relevant.push("CONTACT PAGE:\n" + pages.CONTACT);
        if (pages.HOMEPAGE) relevant.push("HOMEPAGE:\n" + pages.HOMEPAGE.substring(0, 600));
      } else if (theme === 'Trust') {
        if (pages.REVIEWS) relevant.push("REVIEWS PAGE:\n" + pages.REVIEWS);
        if (pages.ABOUT) relevant.push("ABOUT PAGE:\n" + pages.ABOUT);
      } else if (theme === 'SEO' || theme === 'Content') {
        if (pages.SERVICES) relevant.push("SERVICES PAGE:\n" + pages.SERVICES);
        if (pages.HOMEPAGE) relevant.push("HOMEPAGE:\n" + pages.HOMEPAGE);
      } else {
        if (pages.HOMEPAGE) relevant.push("HOMEPAGE:\n" + pages.HOMEPAGE);
      }
    } else if (industry === 'ecommerce') {
      if (theme === 'Checkout' || theme === 'CTA') {
        if (pages.SHOP) relevant.push("SHOP PAGE:\n" + pages.SHOP);
        if (pages.COLLECTIONS) relevant.push("COLLECTIONS PAGE:\n" + pages.COLLECTIONS.substring(0, 500));
      } else if (theme === 'Trust') {
        if (pages.ABOUT) relevant.push("ABOUT PAGE:\n" + pages.ABOUT);
        if (pages.HOMEPAGE) relevant.push("HOMEPAGE:\n" + pages.HOMEPAGE.substring(0, 600));
      } else {
        if (pages.HOMEPAGE) relevant.push("HOMEPAGE:\n" + pages.HOMEPAGE);
      }
    } else if (industry === 'saas') {
      if (theme === 'Pricing') {
        if (pages.PRICING) relevant.push("PRICING PAGE:\n" + pages.PRICING);
        if (pages.HOMEPAGE) relevant.push("HOMEPAGE (context):\n" + pages.HOMEPAGE.substring(0, 500));
      } else if (theme === 'Trust') {
        if (pages.ABOUT) relevant.push("ABOUT PAGE:\n" + pages.ABOUT);
        if (pages.HOMEPAGE) relevant.push("HOMEPAGE:\n" + pages.HOMEPAGE.substring(0, 800));
      } else if (theme === 'Content' || theme === 'Speed') {
        if (pages.FEATURES) relevant.push("FEATURES PAGE:\n" + pages.FEATURES.substring(0, 600));
        if (pages.HOMEPAGE) relevant.push("HOMEPAGE:\n" + pages.HOMEPAGE);
      } else {
        if (pages.HOMEPAGE) relevant.push("HOMEPAGE:\n" + pages.HOMEPAGE);
      }
    } else {
      // Generic fallback
      if (theme === 'Pricing') {
        if (pages.PRICING) relevant.push("PRICING PAGE:\n" + pages.PRICING);
        if (pages.HOMEPAGE) relevant.push("HOMEPAGE (context):\n" + pages.HOMEPAGE.substring(0, 500));
      } else if (theme === 'Trust') {
        if (pages.ABOUT) relevant.push("ABOUT PAGE:\n" + pages.ABOUT);
        if (pages.HOMEPAGE) relevant.push("HOMEPAGE:\n" + pages.HOMEPAGE.substring(0, 800));
      } else if (theme === 'Content' || theme === 'Speed') {
        if (pages.FEATURES) relevant.push("FEATURES PAGE:\n" + pages.FEATURES.substring(0, 600));
        if (pages.HOMEPAGE) relevant.push("HOMEPAGE:\n" + pages.HOMEPAGE);
      } else {
        if (pages.HOMEPAGE) relevant.push("HOMEPAGE:\n" + pages.HOMEPAGE);
      }
    }
    
    if (web) relevant.push(`LIVE WEB CONTEXT:\n${web.substring(0, 400)}`);
    return relevant.join('\n\n') || 'No specific page data found. Use general best practices.';
  }

  const finalFixes = [];
  for (const item of rankedThemes) {
    // 🔥 UPDATED PROMPT: Forces AI to publish the crawler's exact finding + emit a paste-ready element
    const prompt = `You are an elite conversion copywriter. Write ONE fix for the "${item.theme}" problem on ${brand}.

${industryLens(industry)}

RELEVANT LIVE SITE DATA (ground truth — use this to write the fix):
${getThemeContext(item.theme)}

Evidence hint: ${item.quotes[0]}

Write a JSON object with keys action, before, after, copy_ready:
- action: one short strategy sentence (<=120 chars).
- before: one short sentence describing the CURRENT bad state. MUST start with "Crawler found: " and state exactly what the live data showed on the specific page (e.g., "Crawler found: No clickable tel: link on /contact page, only plain text."). <=150 chars.
- after: ONE short, paste-ready line of real marketing copy the client can use, <=${AFTER_MAX} chars. It must be a COMPLETE sentence the client only lightly edits. If a specific proper noun or number is genuinely unknown, put a single [BRACKET] for ONLY that detail inside the otherwise-complete sentence.
- copy_ready: A SPECIFIC, PASTE-READY text element the client can drop directly into their site. Pick the single most useful one for this theme — e.g. a new H1 headline, a meta description, a button label, or a trust-badge line. It MUST be grounded ONLY in the real page content above. If a fact is genuinely unknown, use a [BRACKETED] slot for just that detail. NEVER invent numbers, prices, or claims. <=${COPY_READY_MAX} chars.

Rules: no HTML tags, no {{tokens}}, no invented facts, no multi-sentence dumps. Return JSON only.`;

    const ai = await callGroq(prompt);
    const safeAfter = capSentence(ai.after, AFTER_MAX) || `Improve ${item.theme} using the live site data.`;
    const safeBefore = capSentence(ai.before, 150) || (item.quotes[0] || 'Current state needs improvement.');
    const safeAction = capSentence(ai.action, 160) || `Improve ${item.theme} based on the live evidence.`;
    const safeCopyReady = capSentence(ai.copy_ready, COPY_READY_MAX) || ''; // 🔥 NEW: empty string if AI didn't produce one

    finalFixes.push({
      theme: item.theme,
      title: `Fix your ${item.theme.toLowerCase()}`,
      sources: item.sources,
      confidence: item.sources.length,
      evidence: item.quotes.slice(0, 3),
      action: safeAction, before: safeBefore, after: safeAfter, copy_ready: safeCopyReady, // 🔥 NEW field
      data_source: liveOk ? 'live-web-deep' : 'audit-fallback',
      industry: industry,
    });
  }

  const plan = { engine_version: ENGINE_VERSION, fixes: finalFixes, generated_at: new Date().toISOString(), live_data: liveOk, industry: industry };
  await supabaseAdmin.from('growth_plans').delete().eq('user_id', userId);
  const { error: saveErr } = await supabaseAdmin.from('growth_plans').insert({ user_id: userId, plan_data: plan });
  if (saveErr) console.error('growth_plans save failed:', saveErr.message);
  return NextResponse.json(plan);
}