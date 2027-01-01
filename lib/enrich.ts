// lib/enrich.ts
// Invisible accuracy layer: JS-rendered HTML + metadata, with bot-challenge detection.
// Firecrawl removed. Raw fetch is primary to save credits.

export interface Rendered {
  html: string;
  markdown: string;
  metadata: { title: string; description: string };
  ok: boolean;
  status: 'ok' | 'blocked' | 'failed';
  textLen: number;
  totalChars: number;
  truncated: boolean;
  last300: string;
  source: string;
  httpStatus: number | null;
  error: string | null;
  readerBreakdown: {
    scrapingbee: { html: boolean; status: number | null };
    jina: { markdown: boolean; status: number | null };
    raw: { html: boolean; status: number | null };
  };
}

const clean = (s: string) => (s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

// 🔥 Rule 1: bot-protection signatures. Matched against the first ~600 chars.
const BOT_CHALLENGE = /checking your browser|just a moment|verify you are human|attention required|access denied|enable javascript and cookies|captcha|cf-chl|_cf_chl|are you a robot/i;
function isBlocked(head: string): boolean {
  return BOT_CHALLENGE.test(head || '');
}

function parseHead(html: string): { title: string; description: string } {
  let title = '', description = '';
  const t = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i); if (t) title = clean(t[1]).slice(0, 160);
  const d = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
            html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i);
  if (d) description = d[1].trim().slice(0, 240);
  return { title, description };
}

function parseMarkdownMeta(md: string): { title: string; description: string } {
  let title = '', description = '';
  const t = md.match(/^Title:\s*(.+)$/m); if (t) title = t[1].trim().slice(0, 160);
  const d = md.match(/^Meta Description:\s*(.+)$/im) || md.match(/^Description:\s*(.+)$/im);
  if (d) description = d[1].trim().slice(0, 240);
  return { title, description };
}

// One pass through all readers. Returns the best content it can get + whether it hit a wall.
async function renderPage(url: string): Promise<Rendered> {
  let html = '', markdown = '', title = '', description = '', source = 'none';
  let httpStatus: number | null = null, error: string | null = null;
  const breakdown = {
    scrapingbee: { html: false, status: null as number | null },
    jina: { markdown: false, status: null as number | null },
    raw: { html: false, status: null as number | null },
  };

  // 🔥 1) RAW FETCH FIRST — free, and enough for most server-rendered sites.
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ProductIntelBot/1.0)' } });
    breakdown.raw.status = res.status;
    const h = await res.text();
    if (h && h.length > 300 && !isBlocked(h.slice(0, 600))) {
      const stripped = h.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (stripped.length >= 800) {          // real body, not an empty SPA shell
        html = h; breakdown.raw.html = true; source = 'raw';
      }
    } else if (h && isBlocked(h.slice(0, 600))) {
      error = 'bot-challenge';
    }
  } catch (e: any) { error = e?.message || error; }

  // 🔥 2) Only escalate to PAID renderers if raw gave us nothing usable.
  if (!html || html.length < 500) {
    if (process.env.SCRAPINGBEE_API_KEY) {
      try {
        const res = await fetch(`https://app.scrapingbee.com/api/v1/?api_key=${encodeURIComponent(process.env.SCRAPINGBEE_API_KEY)}&url=${encodeURIComponent(url)}&render_js=true&stealth_proxy=true&wait=3000&timeout=28000`);
        breakdown.scrapingbee.status = res.status;
        const h = await res.text();
        if (h && h.length > 500 && !isBlocked(h.slice(0, 600))) { html = h; breakdown.scrapingbee.html = true; source = 'scrapingbee'; }
      } catch (e: any) { error = e?.message || error; }
    }
  }

  // 🔥 3) Jina as a final free-ish markdown fallback.
  if ((!markdown || markdown.length < 100) && (!html || html.length < 500)) {
    try {
      const res = await fetch(`https://r.jina.ai/${url}`, { headers: { 'Authorization': `Bearer ${process.env.JINA_API_KEY}`, 'Accept': 'text/plain' } });
      breakdown.jina.status = res.status;
      if (res.ok) { const t = await res.text(); if (t && t.length > 100 && !isBlocked(t.slice(0, 600))) { markdown = t; breakdown.jina.markdown = true; if (source === 'none') source = 'jina'; } }
    } catch (e: any) { error = e?.message || error; }
  }

  if (html && (!title || !description)) { const head = parseHead(html); if (!title) title = head.title; if (!description) description = head.description; }
  if (markdown && (!title || !description)) { const mm = parseMarkdownMeta(markdown); if (!title) title = mm.title; if (!description) description = mm.description; }

  const stripped = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const fullText = markdown || stripped;
  const totalChars = fullText.length;
  const truncated = totalChars > 60000;
  const readableText = truncated ? fullText.slice(0, 60000) : fullText;
  const last300 = fullText.slice(-300);
  const textLen = readableText.length;
  const blocked = error === 'bot-challenge' || isBlocked((title || '') + ' ' + fullText.slice(0, 600));
  const ok = !blocked && (html.length > 500 || markdown.length > 500) && textLen >= 800;

  return { html, markdown, metadata: { title, description }, ok, status: blocked ? 'blocked' : (ok ? 'ok' : 'failed'), textLen, totalChars, truncated, last300, source, httpStatus, error, readerBreakdown: breakdown };
}

export async function scrapePage(url: string): Promise<string> {
  const r = await renderPage(url);
  return r.markdown || r.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

export async function scrapePageDetailed(url: string): Promise<Rendered> {
  return renderPage(url);
}

// 🔥 Kept for other routes (like audit) so the build doesn't break.
const INDUSTRY_PATHS: Record<string, string[]> = {
  local:     ['', '/services', '/contact', '/about', '/reviews'],
  ecommerce: ['', '/shop', '/collections', '/about', '/contact'],
  saas:      ['', '/pricing', '/about', '/features', '/contact'],
  blog:      ['', '/about', '/contact', '/work-with-me', '/blog'],
  business:  ['', '/services', '/about', '/contact'],
  generic:   ['', '/pricing', '/about', '/features', '/contact'],
};

export async function crawlKeyPages(baseUrl: string, industry: string = 'generic'): Promise<string> {
  const base = baseUrl.replace(/\/$/, '');
  const paths = INDUSTRY_PATHS[industry] || INDUSTRY_PATHS.generic;
  const results = await Promise.allSettled(paths.map(async (path) => {
    const url = base + path; const text = await scrapePage(url);
    if (text && text.length > 200) { const label = path === '' ? 'HOMEPAGE' : path.toUpperCase().replace('/', ''); return `--- ${label} (${url}) ---\n${text.substring(0, 2000)}`; }
    return null;
  }));
  const valid = results.filter((r): r is PromiseFulfilledResult<string> => r.status === 'fulfilled' && r.value !== null).map(r => r.value);
  if (valid.length === 0) return '';
  return `MULTI-PAGE SITE DATA (${industry}):\n\n${valid.join('\n\n')}`;
}

export async function searchWeb(query: string, maxResults = 3): Promise<string> {
  if (!process.env.TAVILY_API_KEY) return '';
  try {
    const res = await fetch('https://api.tavily.com/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ api_key: process.env.TAVILY_API_KEY, query, search_depth: 'basic', max_results: maxResults, include_answer: false }) });
    const data = await res.json();
    if (data?.results) return data.results.map((r: any) => `[${r.title}](${r.url}): ${r.content}`).join('\n\n');
  } catch (e) { console.warn('Tavily failed:', e); }
  return '';
}

// 🔥 NEW: Returns the rendered HTML string for reachability checks in the audit route.
export async function getRenderedHtml(url: string): Promise<string> {
  const r = await renderPage(url);
  return r.html || '';
}