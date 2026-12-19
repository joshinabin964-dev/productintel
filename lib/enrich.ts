// lib/enrich.ts
// Invisible accuracy layer: richer scraping + live verification.
// Jina is the primary workhorse. Firecrawl is the safety net. Tavily is the fact-checker.

/**
 * Scrapes a webpage using a fallback chain for maximum accuracy.
 * 1. Jina (Fast, standard)
 * 2. Firecrawl (Handles heavy JavaScript/SPA sites if Jina fails)
 * 3. Raw Fetch (Last resort)
 */
export async function scrapePage(url: string): Promise<string> {
  // 1. Try Jina first (Primary)
  try {
    const res = await fetch(`https://r.jina.ai/${url}`, {
      headers: { 
        'Authorization': `Bearer ${process.env.JINA_API_KEY}`,
        'Accept': 'text/plain' // Jina returns clean markdown/text
      },
    });
    
    if (res.ok) {
      const text = await res.text();
      // If Jina returns substantial content, use it.
      if (text && text.length > 100) {
        return text;
      }
    }
  } catch (e) {
    console.warn('Jina scrape failed, falling back to Firecrawl:', e);
  }

  // 2. Fallback: Firecrawl (For JS-heavy sites that return blank to Jina)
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
          timeout: 15000 // 15s timeout so we don't hang
        }),
      });
      
      const data = await res.json();
      const md = data?.data?.markdown;
      
      if (md && md.length > 100) {
        return md;
      }
    } catch (e) {
      console.warn('Firecrawl failed, falling back to raw fetch:', e);
    }
  }

  // 3. Last resort: Raw fetch (Basic HTML)
  try {
    const res = await fetch(url);
    if (res.ok) {
      return await res.text();
    }
  } catch (e) {
    console.warn('Raw fetch failed:', e);
  }

  return ''; // Return empty if all fail
}

/**
 * Searches the live internet to ground AI responses in real-time facts.
 * Prevents the AI from hallucinating outdated competitor info.
 */
export async function searchWeb(query: string, maxResults = 3): Promise<string> {
  if (!process.env.TAVILY_API_KEY) {
    console.warn('Tavily API key missing. Live search disabled.');
    return '';
  }

  try {
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: process.env.TAVILY_API_KEY,
        query,
        search_depth: 'basic', // 'basic' is faster and cheaper than 'advanced'
        max_results: maxResults,
        include_answer: false,
      }),
    });
    
    const data = await res.json();
    
    if (data?.results && data.results.length > 0) {
      // Format results cleanly for the AI to read
      return data.results
        .map((r: any) => `[${r.title}](${r.url}): ${r.content}`)
        .join('\n\n');
    }
  } catch (e) {
    console.warn('Tavily search failed:', e);
  }

  return '';
}