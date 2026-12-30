// lib/enrich.ts
// Invisible accuracy layer: JS-rendered HTML + metadata, with detailed debug info.

export interface Rendered {
  html: string;
  markdown: string;
  metadata: { title: string; description: string };
  ok: boolean;
  textLen: number;
  totalChars: number;
  truncated: boolean;
  last300: string;
  source: string;
  httpStatus: number | null;
  error: string | null;
  readerBreakdown: {
    firecrawl: { html: boolean; markdown: boolean; status: number | null };
    scrapingbee: { html: boolean; status: number | null };
    jina: { markdown: boolean; status: number | null };
    raw: { html: boolean; status: number | null };
  };
}

const clean = (s: string) => (s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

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

async function renderPage(url: string): Promise<Rendered> {
  let html = '', markdown = '', title = '', description = '', source = 'none';
  let httpStatus: number | null = null, error: string | null = null;
  const breakdown = {
    firecrawl: { html: false, markdown: false, status: null as number | null },
    scrapingbee: { html: false, status: null as number | null },
    jina: { markdown: false, status: null as number | null },
    raw: { html: false, status: null as number | null },
  };

  // 1) Firecrawl
  if (process.env.FIRECRAWL_API_KEY) {
    try {
      const res = await fetch('https://api.firecrawl.dev/v1/scrape', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${process.env.FIRECRAWL_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, formats: ['markdown', 'html'], onlyMainContent: false, waitFor: 3500, timeout: 30000 }),
      });
      breakdown.firecrawl.status = res.status;
      const data = await res.json();
      const fcHtml = data?.data?.html || data?.data?.rawHtml || '';
      const fcMd = data?.data?.markdown || '';
      if (fcHtml) { html = fcHtml; breakdown.firecrawl.html = true; }
      if (fcMd) { markdown = fcMd; breakdown.firecrawl.markdown = true; }
      const md = data?.data?.metadata || {};
      if (md.title) title = md.title;
      if (md.description) description = md.description;
      if (fcHtml || fcMd) source = 'firecrawl';
    } catch (e: any) { error = e?.message || 'firecrawl error'; }
  }

  // 2) ScrapingBee (fills HTML gaps)
  if ((!html || html.length < 500) && process.env.SCRAPINGBEE_API_KEY) {
    try {
      const res = await fetch(`https://app.scrapingbee.com/api/v1/?api_key=${encodeURIComponent(process.env.SCRAPINGBEE_API_KEY)}&url=${encodeURIComponent(url)}&render_js=true&wait=3000&timeout=25000`);
      breakdown.scrapingbee.status = res.status;
      const h = await res.text();
      if (h && h.length > 500) { html = h; breakdown.scrapingbee.html = true; if (source === 'none') source = 'scrapingbee'; }
    } catch (e: any) { error = e?.message || error; }
  }

  // 3) Raw fetch (guaranteed HTML for title/meta)
  if (!html || html.length < 500) {
    try {
      const res = await fetch(url);
      breakdown.raw.status = res.status;
      const h = await res.text();
      if (h && h.length > 300) { html = h; breakdown.raw.html = true; if (source === 'none') source = 'raw'; }
    } catch (e: any) { error = e?.message || error; }
  }

  // 4) Jina markdown fallback
  if (!markdown || markdown.length < 100) {
    try {
      const res = await fetch(`https://r.jina.ai/${url}`, { headers: { 'Authorization': `Bearer ${process.env.JINA_API_KEY}`, 'Accept': 'text/plain' } });
      breakdown.jina.status = res.status;
      if (res.ok) { const t = await res.text(); if (t && t.length > 100) { markdown = t; breakdown.jina.markdown = true; if (source === 'none') source = 'jina'; } }
    } catch (e: any) { error = e?.message || error; }
  }

  // Fill title/description from raw HTML head if still empty
  if (html && (!title || !description)) { const head = parseHead(html); if (!title) title = head.title; if (!description) description = head.description; }
  // Fill from markdown headers if STILL empty
  if (markdown && (!title || !description)) { const mm = parseMarkdownMeta(markdown); if (!title) title = mm.title; if (!description) description = mm.description; }

  const stripped = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const fullText = markdown || stripped;
  const totalChars = fullText.length;
  const truncated = totalChars > 60000;
  const readableText = truncated ? fullText.slice(0, 60000) : fullText;
  const last300 = fullText.slice(-300);
  const textLen = readableText.length;
  const ok = (html.length > 500 || markdown.length > 500) && textLen >= 800;

  return { html, markdown, metadata: { title, description }, ok, textLen, totalChars, truncated, last300, source, httpStatus, error, readerBreakdown: breakdown };
}

export async function scrapePage(url: string): Promise<string> {
  const r = await renderPage(url);
  return r.markdown || r.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

export async function scrapePageDetailed(url: string): Promise<Rendered> {
  return renderPage(url);
}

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