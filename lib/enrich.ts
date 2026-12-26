// lib/enrich.ts
// Invisible accuracy layer: JS-rendered scraping (Firecrawl) + fallback chain.

/**
 * 🔥 PRIMARY: Firecrawl renders JavaScript (real headless browser) and returns the
 * hydrated page as markdown. This is what fixes the "no CTA / no H1" bug on SPAs.
 * waitFor gives client-rendered React time to mount before extraction.
 */
export async function scrapePage(url: string): Promise<string> {
  // 1) Firecrawl (renders JS) — the correct tool for Vercel serverless.
  if (process.env.FIRECRAWL_API_KEY) {
    try {
      const res = await fetch('https://api.firecrawl.dev/v1/scrape', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${process.env.FIRECRAWL_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url,
          formats: ['markdown'],
          onlyMainContent: false,   // keep header/footer/buttons, not just article body
          waitFor: 3000,            // wait for SPA hydration before scraping
          timeout: 30000,
        }),
      });
      const data = await res.json();
      const md = data?.data?.markdown;
      if (md && md.length > 100) return md;
      console.warn('Firecrawl returned empty/short markdown for', url);
    } catch (e) {
      console.warn('Firecrawl failed:', e);
    }
  } else {
    console.warn('FIRECRAWL_API_KEY not set — JS-rendered scraping disabled, falling back to Jina/raw.');
  }

  // 2) Jina (renders JS too, but less reliable for complex SPAs)
  try {
    const res = await fetch(`https://r.jina.ai/${url}`, {
      headers: { 'Authorization': `Bearer ${process.env.JINA_API_KEY}`, 'Accept': 'text/plain' },
    });
    if (res.ok) {
      const text = await res.text();
      if (text && text.length > 100) return text;
    }
  } catch (e) { console.warn('Jina failed:', e); }

  // 3) Raw fetch (NO JS — last resort, will miss SPA content)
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
 * 🔥 Smart Multi-Page Crawl — industry-aware, now JS-rendered via Firecrawl.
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