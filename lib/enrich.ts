// lib/enrich.ts
// Invisible accuracy layer: JS-rendered HTML + metadata extraction (ScrapingBee/Firecrawl) + fallbacks.

export interface Rendered {
  html: string;
  markdown: string;
  metadata: { title: string; description: string };
  ok: boolean;          // renderer returned real content
  textLen: number;      // length of readable text (markdown or stripped html)
  source: string;
}

async function renderPage(url: string): Promise<Rendered> {
  let html = '', markdown = '', title = '', description = '', source = 'none';

  // 1) Firecrawl — gives markdown + html + metadata (best structured source).
  if (process.env.FIRECRAWL_API_KEY) {
    try {
      const res = await fetch('https://api.firecrawl.dev/v1/scrape', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${process.env.FIRECRAWL_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, formats: ['markdown', 'html'], onlyMainContent: false, waitFor: 3500, timeout: 30000 }),
      });
      const data = await res.json();
      html = data?.data?.html || data?.data?.rawHtml || '';
      markdown = data?.data?.markdown || '';
      title = data?.data?.metadata?.title || '';
      description = data?.data?.metadata?.description || '';
      source = 'firecrawl';
    } catch (e) { console.warn('Firecrawl failed:', e); }
  }

  // 2) ScrapingBee — rendered HTML only (no markdown). Fills gaps.
  if ((!html || html.length < 300) && process.env.SCRAPINGBEE_API_KEY) {
    try {
      const res = await fetch(`https://app.scrapingbee.com/api/v1/?api_key=${encodeURIComponent(process.env.SCRAPINGBEE_API_KEY)}&url=${encodeURIComponent(url)}&render_js=true&wait=3000&timeout=25000`);
      if (res.ok) { const h = await res.text(); if (h && h.length > 300) { html = h; source = 'scrapingbee'; } }
    } catch (e) { console.warn('ScrapingBee failed:', e); }
  }

  // 3) Jina — markdown fallback.
  if (!markdown || markdown.length < 100) {
    try {
      const res = await fetch(`https://r.jina.ai/${url}`, { headers: { 'Authorization': `Bearer ${process.env.JINA_API_KEY}`, 'Accept': 'text/plain' } });
      if (res.ok) { const t = await res.text(); if (t && t.length > 100) { markdown = t; if (source === 'none') source = 'jina'; } }
    } catch (e) { console.warn('Jina failed:', e); }
  }

  // 4) Raw fetch — last resort (no JS).
  if ((!html || html.length < 300) && (!markdown || markdown.length < 100)) {
    try { const res = await fetch(url); if (res.ok) { html = await res.text(); source = 'raw'; } } catch (e) { console.warn('Raw fetch failed:', e); }
  }

  // Pull title/description from raw HTML head if metadata was empty.
  if (!title) { const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i); if (m) title = m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); }
  if (!description) {
    const m = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i);
    if (m) description = m[1].trim();
  }

  const stripped = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const textLen = Math.max(markdown.length, stripped.length);
  const ok = (html.length > 500 || markdown.length > 500) && textLen >= 800;

  return { html, markdown, metadata: { title, description }, ok, textLen, source };
}

/** Back-compat: other callers still get a string. */
export async function scrapePage(url: string): Promise<string> {
  const r = await renderPage(url);
  return r.markdown || r.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Engine uses this to get raw HTML + metadata + ok flag. */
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