// lib/enrich.ts
// Invisible accuracy layer: JS-rendered HTML extraction (ScrapingBee/Firecrawl) + fallbacks.

function extractDomSummary(html: string): string {
  if (!html) return '';
  const clean = (s: string) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

  // TITLE
  let title = '';
  const tm = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (tm) title = clean(tm[1]).slice(0, 120);

  // META DESCRIPTION
  let meta = '';
  const md = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)
        || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i);
  if (md) meta = clean(md[1]).slice(0, 200);

  // H1
  const h1s = new Set<string>();
  (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/gi) || []).forEach(m => { const t = clean(m); if (t && t.length <= 120) h1s.add(t); });

  // BUTTONS / CTAs
  const buttons = new Set<string>();
  (html.match(/<button[^>]*>([\s\S]*?)<\/button>/gi) || []).forEach(m => { const t = clean(m); if (t && t.length <= 50) buttons.add(t); });
  (html.match(/<a[^>]*class="[^"]*(?:btn|cta|button)[^"]*"[^>]*>([\s\S]*?)<\/a>/gi) || []).forEach(m => { const t = clean(m); if (t && t.length <= 50) buttons.add(t); });
  (html.match(/<a[^>]*>([\s\S]*?)<\/a>/gi) || []).forEach(m => { const t = clean(m); if (t && /^(start|browse|get|sign|try|book|contact|buy|join|create|request|see|view|shop|explore|claim|launch|discover|work with)/i.test(t) && t.length <= 50) buttons.add(t); });

  // NAV links (first <nav> block)
  const navLinks = new Set<string>();
  const navBlock = html.match(/<nav[^>]*>([\s\S]*?)<\/nav>/i) || html.match(/<header[^>]*>([\s\S]*?)<\/header>/i);
  if (navBlock) (navBlock[1].match(/<a[^>]*>([\s\S]*?)<\/a>/gi) || []).forEach(m => { const t = clean(m); if (t && t.length <= 30) navLinks.add(t); });

  // FOOTER presence + its links
  const footerBlock = html.match(/<footer[^>]*>([\s\S]*?)<\/footer>/i);
  const footerPresent = !!footerBlock;
  const footerLinks = new Set<string>();
  if (footerBlock) (footerBlock[1].match(/<a[^>]*>([\s\S]*?)<\/a>/gi) || []).forEach(m => { const t = clean(m); if (t && t.length <= 30) footerLinks.add(t); });

  const lines = ['RENDERED_DOM_SUMMARY'];
  lines.push(`TITLE: ${title || 'none'}`);
  lines.push(`META_DESCRIPTION: ${meta || 'none'}`);
  lines.push(`H1: ${[...h1s].slice(0, 3).map(h => `"${h}"`).join(' | ') || 'none detected'}`);
  lines.push(`BUTTONS: ${[...buttons].slice(0, 8).map(b => `"${b}"`).join(', ') || 'none detected'}`);
  lines.push(`NAV_LINKS: ${[...navLinks].slice(0, 10).join(', ') || 'none'}`);
  lines.push(`FOOTER: ${footerPresent ? 'present' : 'missing'}`);
  lines.push(`FOOTER_LINKS: ${[...footerLinks].slice(0, 12).join(', ') || 'none'}`);
  return lines.join('\n');
}

async function renderPage(url: string): Promise<{ html: string; markdown: string; source: string }> {
  if (process.env.SCRAPINGBEE_API_KEY) {
    try {
      const res = await fetch(`https://app.scrapingbee.com/api/v1/?api_key=${encodeURIComponent(process.env.SCRAPINGBEE_API_KEY)}&url=${encodeURIComponent(url)}&render_js=true&wait=3000&timeout=25000`);
      if (res.ok) { const html = await res.text(); if (html && html.length > 300) return { html, markdown: '', source: 'scrapingbee' }; }
    } catch (e) { console.warn('ScrapingBee failed:', e); }
  }
  if (process.env.FIRECRAWL_API_KEY) {
    try {
      const res = await fetch('https://api.firecrawl.dev/v1/scrape', {
        method: 'POST', headers: { 'Authorization': `Bearer ${process.env.FIRECRAWL_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, formats: ['markdown', 'html'], onlyMainContent: false, waitFor: 3500, timeout: 30000 }),
      });
      const data = await res.json();
      const md = data?.data?.markdown || ''; const html = data?.data?.html || data?.data?.rawHtml || '';
      if ((md && md.length > 100) || (html && html.length > 300)) return { html, markdown: md, source: 'firecrawl' };
    } catch (e) { console.warn('Firecrawl failed:', e); }
  }
  try {
    const res = await fetch(`https://r.jina.ai/${url}`, { headers: { 'Authorization': `Bearer ${process.env.JINA_API_KEY}`, 'Accept': 'text/plain' } });
    if (res.ok) { const text = await res.text(); if (text && text.length > 100) return { html: '', markdown: text, source: 'jina' }; }
  } catch (e) { console.warn('Jina failed:', e); }
  try { const res = await fetch(url); if (res.ok) return { html: await res.text(), markdown: '', source: 'raw' }; } catch (e) { console.warn('Raw fetch failed:', e); }
  return { html: '', markdown: '', source: 'none' };
}

export async function scrapePage(url: string): Promise<string> {
  const { html, markdown } = await renderPage(url);
  const summary = extractDomSummary(html);
  const body = markdown || html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return (summary ? summary + '\n\n' : '') + (body || '');
}

const INDUSTRY_PATHS: Record<string, string[]> = {
  local:     ['', '/services', '/contact', '/about', '/reviews'],
  ecommerce: ['', '/shop', '/collections', '/about', '/contact'],
  saas:      ['', '/pricing', '/about', '/features', '/contact'],
  blog:      ['', '/about', '/contact', '/work-with-me', '/blog'],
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