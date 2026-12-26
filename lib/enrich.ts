// lib/enrich.ts
// Invisible accuracy layer: Playwright headless browser + fallback chain.

import { chromium } from 'playwright';

/**
 * 🔥 NEW: Playwright-based scraper that renders JavaScript and waits for full load.
 * Extracts headings, buttons, footer, and full text from the rendered DOM.
 */
export async function scrapePageWithPlaywright(url: string): Promise<string> {
  let browser;
  try {
    browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
    const page = await browser.newPage();
    
    // Navigate and wait for full load
    await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
    
    // Wait a bit more for any lazy-loaded content
    await page.waitForTimeout(2000);
    
    // Extract structured data from the rendered DOM
    const renderedData = await page.evaluate(() => {
      const headings = Array.from(document.querySelectorAll('h1, h2, h3'))
        .map(el => el.textContent?.trim())
        .filter(Boolean);
      
      const buttons = Array.from(document.querySelectorAll('button, a[role="button"], a.cta, [class*="cta"]'))
        .map(el => el.textContent?.trim())
        .filter(Boolean);
      
      const footer = document.querySelector('footer')?.textContent?.trim() || '';
      const fullText = document.body?.innerText || '';
      
      return { headings, buttons, footer, fullText };
    });
    
    await page.close();
    
    // Format the extracted data
    const parts: string[] = [];
    if (renderedData.headings.length > 0) {
      parts.push(`HEADINGS:\n${renderedData.headings.map(h => `- ${h}`).join('\n')}`);
    }
    if (renderedData.buttons.length > 0) {
      parts.push(`BUTTONS/CTAs:\n${renderedData.buttons.map(b => `- ${b}`).join('\n')}`);
    }
    if (renderedData.footer) {
      parts.push(`FOOTER:\n${renderedData.footer}`);
    }
    if (renderedData.fullText) {
      parts.push(`FULL TEXT:\n${renderedData.fullText.substring(0, 5000)}`);
    }
    
    return parts.join('\n\n');
  } catch (e) {
    console.warn('Playwright scrape failed:', e);
    return '';
  } finally {
    if (browser) await browser.close();
  }
}

/**
 * Scrapes a single webpage using Playwright first, then fallback chain.
 */
export async function scrapePage(url: string): Promise<string> {
  // 🔥 PRIMARY: Playwright (renders JavaScript)
  const playwrightResult = await scrapePageWithPlaywright(url);
  if (playwrightResult && playwrightResult.length > 100) return playwrightResult;

  // FALLBACK 1: Jina
  try {
    const res = await fetch(`https://r.jina.ai/${url}`, {
      headers: { 'Authorization': `Bearer ${process.env.JINA_API_KEY}`, 'Accept': 'text/plain' },
    });
    if (res.ok) {
      const text = await res.text();
      if (text && text.length > 100) return text;
    }
  } catch (e) { console.warn('Jina failed:', e); }

  // FALLBACK 2: Firecrawl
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

  // FALLBACK 3: Raw fetch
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
 * 🔥 Smart Multi-Page Crawl — now industry-aware with Playwright.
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