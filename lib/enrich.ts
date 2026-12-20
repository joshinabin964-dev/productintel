// lib/enrich.ts
// Invisible accuracy layer: richer scraping + live verification.

/**
 * Scrapes a single webpage using a fallback chain.
 */
export async function scrapePage(url: string): Promise<string> {
  try {
    const res = await fetch(`https://r.jina.ai/${url}`, {
      headers: { 'Authorization': `Bearer ${process.env.JINA_API_KEY}`, 'Accept': 'text/plain' },
    });
    if (res.ok) {
      const text = await res.text();
      if (text && text.length > 100) return text;
    }
  } catch (e) { console.warn('Jina failed:', e); }

  if (process.env.FIRECRAWL_API_KEY) {
    try {
      const res = await fetch('https://api.firecrawl.dev/v1/scrape', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${process.env.FIRECRAWL_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, formats: ['markdown'], timeout: 15000 }),
      });
      const data = await res.json();
      if (data?.data?.markdown && data.data.markdown.length > 100) return data.data.markdown;
    } catch (e) { console.warn('Firecrawl failed:', e); }
  }

  try {
    const res = await fetch(url);
    if (res.ok) return await res.text();
  } catch (e) { console.warn('Raw fetch failed:', e); }

  return '';
}

// 🔥 INDUSTRY PATHS: each vertical scrapes the pages that actually matter for it.
const INDUSTRY_PATHS: Record<string, string[]> = {
  local:     ['', '/services', '/contact', '/about', '/reviews'],
  ecommerce: ['', '/shop', '/collections', '/about', '/contact'],
  saas:      ['', '/pricing', '/about', '/features', '/contact'],
  generic:   ['', '/pricing', '/about', '/features', '/contact'],
};

/**
 * 🔥 Smart Multi-Page Crawl — now industry-aware.
 * industry param is OPTIONAL so existing callers (growth-engine) keep working unchanged.
 */
export async function crawlKeyPages(baseUrl: string, industry: string = 'generic'): Promise<string> {
  const base = baseUrl.replace(/\/$/, '');
  const paths = INDUSTRY_PATHS[industry] || INDUSTRY_PATHS.generic;

  const results = await Promise.allSettled(
    paths.map(async (path) => {
      const url = base + path;
      const text = await scrapePage(url);
      if (text && text.length > 200) {
        const label = path === '' ? 'HOMEPAGE' : path.toUpperCase().replace('/', '');
        return `--- ${label} (${url}) ---\n${text.substring(0, 1500)}`;
      }
      return null;
    })
  );

  const validPages = results
    .filter((r): r is PromiseFulfilledResult<string> => r.status === 'fulfilled' && r.value !== null)
    .map((r) => r.value);

  if (validPages.length === 0) return '';
  return `MULTI-PAGE SITE DATA (${industry}):\n\n${validPages.join('\n\n')}`;
}

/**
 * Searches the live internet (Tavily).
 */
export async function searchWeb(query: string, maxResults = 3): Promise<string> {
  if (!process.env.TAVILY_API_KEY) return '';
  try {
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: process.env.TAVILY_API_KEY,
        query, search_depth: 'basic', max_results: maxResults, include_answer: false,
      }),
    });
    const data = await res.json();
    if (data?.results) return data.results.map((r: any) => `[${r.title}](${r.url}): ${r.content}`).join('\n\n');
  } catch (e) { console.warn('Tavily failed:', e); }
  return '';
}