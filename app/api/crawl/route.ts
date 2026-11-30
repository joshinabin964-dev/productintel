import { NextRequest, NextResponse } from 'next/server';
import * as cheerio from 'cheerio';
import { URL } from 'url';

function analyzePage(html: string, baseUrl: string) {
  const $ = cheerio.load(html);

  let imagesWithoutAlt = 0;
  let buttonsWithoutText = 0;
  let inputsWithoutLabels = 0;
  let headingHierarchyErrors = 0;
  let h1Count = 0;
  let formFieldCount = 0;
  let interactiveElementCount = 0;
  let scriptTagCount = 0;
  let inlineStyleCount = 0;
  let internalLinks: string[] = [];

  const title = $('title').first().text();
  const titleLength = title ? title.length : 0;
  const hasMetaDescription = $('meta[name="description"]').length > 0;

  $('img').each((_, el) => {
    if (!$(el).attr('alt') || $(el).attr('alt')!.trim() === '') imagesWithoutAlt++;
  });

  $('button, a').each((_, el) => {
    const text = $(el).text().trim();
    const hasImg = $(el).find('img').length > 0;
    if (text === '' && !hasImg) buttonsWithoutText++;
  });

  $('input, textarea, select').each((_, el) => {
    formFieldCount++;
    const id = $(el).attr('id');
    const hasAria = $(el).attr('aria-label');
    const hasLabel = id ? $(`label[for="${id}"]`).length > 0 : false;
    if (!hasLabel && !hasAria) inputsWithoutLabels++;
  });

  let lastLevel = 0;
  $('h1, h2, h3, h4, h5, h6').each((_, el) => {
    const level = parseInt(el.tagName.charAt(1));
    if (level === 1) h1Count++;
    if (lastLevel > 0 && level > lastLevel + 1) headingHierarchyErrors++;
    lastLevel = level;
  });

  const totalDomNodes = $('*').length;
  $('a, button, input, textarea, select, [onclick], [role="button"]').each(() => interactiveElementCount++);
  scriptTagCount = $('script').length;
  inlineStyleCount = $('[style]').length;
  const totalHtmlSizeKB = html.length / 1024;

  $('a').each((_, el) => {
    const href = $(el).attr('href');
    if (href && href.startsWith('/') && !href.startsWith('//')) {
      try {
        const fullUrl = new URL(href, baseUrl).href;
        if (!internalLinks.includes(fullUrl) && !fullUrl.includes('#')) internalLinks.push(fullUrl);
      } catch (e) {}
    }
  });

  return {
    titleLength,
    hasMetaDescription,
    h1Count,
    headingHierarchyErrors,
    imagesWithoutAlt,
    buttonsWithoutText,
    inputsWithoutLabels,
    totalDomNodes,
    formFieldCount,
    interactiveElementCount,
    scriptTagCount,
    inlineStyleCount,
    totalHtmlSizeKB,
    internalLinks: internalLinks.slice(0, 10),
  };
}

export async function POST(request: NextRequest) {
  try {
    const { url } = await request.json();
    if (!url) return NextResponse.json({ error: 'URL is required' }, { status: 400 });

    // 1. STRICT URL FORMAT CHECK
    let parsed;
    try { 
      parsed = new URL(url); 
      if (!parsed.protocol.startsWith('http')) {
        return NextResponse.json({ error: 'URL must start with http:// or https://' }, { status: 400 });
      }
    } catch { 
      return NextResponse.json({ error: 'Invalid URL format. Please check for typos.' }, { status: 400 }); 
    }
    
    const baseUrl = parsed.origin;
    const headers = { 'User-Agent': 'ProductIntel-Bot/1.0' };

    // 2. FETCH AND CHECK HTTP STATUS
    let mainResponse;
    try {
      mainResponse = await fetch(url, { headers, redirect: 'follow' });
    } catch (e) {
      return NextResponse.json({ error: 'Could not connect to this website. The domain may not exist or is offline.' }, { status: 400 });
    }

    // If the server says 404, 403, 500, etc., we STOP immediately.
    if (!mainResponse.ok) {
      return NextResponse.json({ error: `Website returned error code ${mainResponse.status}. The page does not exist or is blocking access.` }, { status: 400 });
    }

    const mainHtml = await mainResponse.text();

    // 3. CHECK IF PAGE IS TOO SMALL (Empty or Error Page)
    if (mainHtml.length < 1000) {
      return NextResponse.json({ error: 'Website appears to be empty or invalid.' }, { status: 400 });
    }

    // 4. CHECK FOR "SOFT 404s" (Pages that return 200 OK but are actually "Not Found" pages)
    const $ = cheerio.load(mainHtml);
    const pageTitle = $('title').first().text().toLowerCase();
    if (pageTitle.includes('404') || pageTitle.includes('not found') || pageTitle.includes('page not found')) {
      return NextResponse.json({ error: 'This specific page returns a "404 Not Found" error. Please enter a valid, existing page URL.' }, { status: 400 });
    }

    // 5. ANALYZE THE VALID PAGE
    const mainMetrics = analyzePage(mainHtml, url);

    const extraLinks = mainMetrics.internalLinks.slice(0, 4);
    const extraResults = await Promise.all(
      extraLinks.map(async (link) => {
        try { 
          const res = await fetch(link, { headers }); 
          if (res.ok) return analyzePage(await res.text(), link); 
        } catch (e) {}
        return null;
      })
    );

    const pages = [mainMetrics, ...extraResults.filter((p): p is NonNullable<typeof p> => p !== null)] as any[];
    
    const aggregate = {
      titleLength: mainMetrics.titleLength,
      hasMetaDescription: mainMetrics.hasMetaDescription,
      h1Count: pages.reduce((a: number, p: any) => a + (p.h1Count || 0), 0),
      headingHierarchyErrors: pages.reduce((a: number, p: any) => a + (p.headingHierarchyErrors || 0), 0),
      imagesWithoutAlt: pages.reduce((a: number, p: any) => a + (p.imagesWithoutAlt || 0), 0),
      buttonsWithoutText: pages.reduce((a: number, p: any) => a + (p.buttonsWithoutText || 0), 0),
      inputsWithoutLabels: pages.reduce((a: number, p: any) => a + (p.inputsWithoutLabels || 0), 0),
      totalDomNodes: pages.reduce((a: number, p: any) => a + (p.totalDomNodes || 0), 0),
      formFieldCount: pages.reduce((a: number, p: any) => a + (p.formFieldCount || 0), 0),
      interactiveElementCount: pages.reduce((a: number, p: any) => a + (p.interactiveElementCount || 0), 0),
      scriptTagCount: pages.reduce((a: number, p: any) => a + (p.scriptTagCount || 0), 0),
      inlineStyleCount: pages.reduce((a: number, p: any) => a + (p.inlineStyleCount || 0), 0),
      totalHtmlSizeKB: pages.reduce((a: number, p: any) => a + (p.totalHtmlSizeKB || 0), 0),
    };

    return NextResponse.json({ pagesCrawled: pages.length, metrics: aggregate });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}