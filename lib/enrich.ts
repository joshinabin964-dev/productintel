// lib/enrich.ts
// Invisible accuracy layer: JS-rendered HTML extraction (ScrapingBee/Firecrawl) + fallbacks.

/**
 * 🔥 Extract buttons, h1, footer presence from RENDERED HTML.
 * This is the real fix — markdown strips button semantics, HTML keeps them.
 */
function extractDomSummary(html: string): string {
  if (!html) return '';
  const buttons = new Set<string>();
  const h1s = new Set<string>();

  // <button>...</button>
  (html.match(/<button[^>]*>([\s\S]*?)<\/button>/gi) || []).forEach(m => {
    const t = m.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (t && t.length <= 50) buttons.add(t);
  });
  // <a> with button/cta class or role
  (html.match(/<a[^>]*class="[^"]*(?:btn|cta|button)[^"]*"[^>]*>([\s\S]*?)<\/a>/gi) || []).forEach(m => {
    const t = m.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (t && t.length <= 50) buttons.add(t);
  });
  // <a> with action-verb text
  (html.match(/<a[^>]*>([\s\S]*?)<\/a>/gi) || []).forEach(m => {
    const t = m.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (t && /^(start|browse|get|sign|try|book|contact|buy|join|create|request|see|view|shop|explore|claim|launch|discover)/i.test(t) && t.length <= 50) buttons.add(t);
  });
  // <h1>
  (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/gi) || []).forEach(m => {
    const t = m.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (t && t.length <= 120) h1s.add(t);
  });

  const footer = /<footer[\s>]/i.test(html) ? 'present' : 'missing';
  const lines: string[] = [];
  lines.push(`RENDERED_DOM_SUMMARY`);
  lines.push(`BUTTONS: ${[...buttons].slice(0, 8).map(b => `"${b}"`).join(', ') || 'none detected'}`);
  lines.push(`H1: ${[...h1s].slice(0, 3).map(h => `"${h}"`).join(' | ') || 'none detected'}`);
  lines.push(`FOOTER: ${footer}`);
  return lines.join('\n');
}

/**
 * 🔥 Render a URL to real HTML. ScrapingBee primary (render_js), Firecrawl html secondary, Jina, raw last.
 * Returns { html, markdown, source } so callers can both read text AND parse DOM.
 */
async function renderPage(url: string): Promise<{ html: string; markdown: string; source: string }> {
  // 1) ScrapingBee — returns fully rendered HTML, perfect for button/h1 extraction.
  if (process.env.SCRAPINGBEE_API_KEY) {
    try {
      const res = await fetch(`https://app.scrapingbee.com/api/v1/?api_key=${encodeURIComponent(process.env.SCRAPINGBEE_API_KEY)}&url=${encodeURIComponent(url)}&render_js=true&wait=3000&timeout=25000`);
      if (res.ok) {
        const html = await res.text();
        if (html && html.length > 300) return { html, markdown: '', source: 'scrapingbee' };
      }
    } catch (e) { console.warn('ScrapingBee failed:', e); }
  }

  // 2) Firecrawl — request BOTH markdown and html so we can parse tags.
  if (process.env.FIRECRAWL_API_KEY) {
    try {
      const res = await fetch('https://api.firecrawl.dev/v1/scrape', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${process.env.FIRECRAWL_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, formats: ['markdown', 'html'], onlyMainContent: false, waitFor: 3500, timeout: 30000 }),
      });
      const data = await res.json();
      const md = data?.data?.markdown || '';
      const html = data?.data?.html || data?.data?.rawHtml || '';
      if ((md && md.length > 100) || (html && html.length > 300)) {
        return { html, markdown: md, source: 'firecrawl' };
      }
    } catch (e) { console.warn('Firecrawl failed:', e); }
  }

  // 3) Jina — markdown, renders JS for many sites.
  try {
    const res = await fetch(`https://r.jina.ai/${url}`, { headers: { 'Authorization': `Bearer ${process.env.JINA_API_KEY}`, 'Accept': 'text/plain' } });
    if (res.ok) { const text = await res.text(); if (text && text.length > 100) return { html: '', markdown: text, source: 'jina' }; }
  } catch (e) { console.warn('Jina failed:', e); }

  // 4) Raw fetch — NO JS, last resort.
  try {
    const res = await fetch(url);
    if (res.ok) return { html: await res.text(), markdown: '', source: 'raw' };
  } catch (e) { console.warn('Raw fetch failed:', e); }

  return { html: '', markdown: '', source: 'none' };
}

/**
 * 🔥 Scrape a page: returns markdown (for LLM reading) PLUS a RENDERED_DOM_SUMMARY at the TOP
 * so button/h1/footer truth survives truncation and is visible to every consumer (audit + fixes).
 */
export async function scrapePage(url: string): Promise<string> {
  const { html, markdown, source } = await renderPage(url);
  const summary = extractDomSummary(html);
  // Put summary FIRST so crawlKeyPages' 1500-char cut never loses it.
  const body = markdown || html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const out = (summary ? summary + '\n\n' : '') + (body || '');
  return out;
}

// 🔥 INDUSTRY PATHS
const INDUSTRY_PATHS: Record<string, string[]> = {
  local:     ['', '/services', '/contact', '/about', '/reviews'],
  ecommerce: ['', '/shop', '/collections', '/about', '/contact'],
  saas:      ['', '/pricing', '/about', '/features', '/contact'],
  generic:   ['', '/pricing', '/about', '/features', '/contact'],
};

export async function crawlKeyPages(baseUrl: string, industry: string = 'generic'): Promise<string> {
  const base = baseUrl.replace(/\/$/, '');
  const paths = INDUSTRY_PATHS[industry] || INDUSTRY_PATHS.generic;
  const results = await Promise.allSettled(
    paths.map(async (path) => {
      const url = base + path;
      const text = await scrapePage(url);
      if (text && text.length > 200) {
        const label = path === '' ? 'HOMEPAGE' : path.toUpperCase().replace('/', '');
        return `--- ${label} (${url}) ---\n${text.substring(0, 2000)}`;
      }
      return null;
    })
  );
  const validPages = results.filter((r): r is PromiseFulfilledResult<string> => r.status === 'fulfilled' && r.value !== null).map(r => r.value);
  if (validPages.length === 0) return '';
  return `MULTI-PAGE SITE DATA (${industry}):\n\n${validPages.join('\n\n')}`;
}

export async function searchWeb(query: string, maxResults = 3): Promise<string> {
  if (!process.env.TAVILY_API_KEY) return '';
  try {
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: process.env.TAVILY_API_KEY, query, search_depth: 'basic', max_results: maxResults, include_answer: false }),
    });
    const data = await res.json();
    if (data?.results) return data.results.map((r: any) => `[${r.title}](${r.url}): ${r.content}`).join('\n\n');
  } catch (e) { console.warn('Tavily failed:', e); }
  return '';
}