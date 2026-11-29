import { NextRequest, NextResponse } from 'next/server';
import * as cheerio from 'cheerio';
import { URL } from 'url';

// Returns an object that EXACTLY matches the DOMMetrics interface
// so the orchestrator never reads an undefined field.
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

  // SEO
  const title = $('title').first().text();
  const titleLength = title ? title.length : 0;
  const hasMetaDescription = $('meta[name="description"]').length > 0;

  // Accessibility + Headings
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

  // UI/UX + Performance
  const totalDomNodes = $('*').length;
  $('a, button, input, textarea, select, [onclick], [role="button"]').each(() => interactiveElementCount++);
  scriptTagCount = $('script').length;
  inlineStyleCount = $('[style]').length;
  const totalHtmlSizeKB = html.length / 1024;

  // Internal links for multi-page crawl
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

    let parsed;
    try { parsed = new URL(url); } catch { return NextResponse.json({ error: 'Invalid URL format' }, { status: 400 }); }
    const baseUrl = parsed.origin;

    const headers = { 'User-Agent': 'ProductIntel-Bot/1.0' };

    // 1. Main page
    const mainResponse = await fetch(url, { headers });
    if (!mainResponse.ok) throw new Error(`Target returned ${mainResponse.status}. Is the URL public?`);
    const mainHtml = await mainResponse.text();
    if (mainHtml.length < 100) throw new Error('Retrieved HTML is too small.');
    const mainMetrics = analyzePage(mainHtml, url);

    // 2. Up to 4 internal pages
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

    // 3. Aggregate into ONE DOMMetrics-shaped object (sum numeric fields)
    const pages = [mainMetrics, ...extraResults.filter(Boolean)];
    const aggregate = {
      titleLength: mainMetrics.titleLength,
      hasMetaDescription: mainMetrics.hasMetaDescription,
      h1Count: pages.reduce((a, p) => a + p.h1Count, 0),
      headingHierarchyErrors: pages.reduce((a, p) => a + p.headingHierarchyErrors, 0),
      imagesWithoutAlt: pages.reduce((a, p) => a + p.imagesWithoutAlt, 0),
      buttonsWithoutText: pages.reduce((a, p) => a + p.buttonsWithoutText, 0),
      inputsWithoutLabels: pages.reduce((a, p) => a + p.inputsWithoutLabels, 0),
      totalDomNodes: pages.reduce((a, p) => a + p.totalDomNodes, 0),
      formFieldCount: pages.reduce((a, p) => a + p.formFieldCount, 0),
      interactiveElementCount: pages.reduce((a, p) => a + p.interactiveElementCount, 0),
      scriptTagCount: pages.reduce((a, p) => a + p.scriptTagCount, 0),
      inlineStyleCount: pages.reduce((a, p) => a + p.inlineStyleCount, 0),
      totalHtmlSizeKB: pages.reduce((a, p) => a + p.totalHtmlSizeKB, 0),
    };

    return NextResponse.json({ pagesCrawled: pages.length, metrics: aggregate });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}