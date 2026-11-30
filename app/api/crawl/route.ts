import { NextRequest, NextResponse } from 'next/server';
import * as cheerio from 'cheerio';
import { URL } from 'url';

interface PageMetrics {
  titleLength: number;
  hasMetaDescription: boolean;
  h1Count: number;
  headingHierarchyErrors: number;
  imagesWithoutAlt: number;
  buttonsWithoutText: number;
  inputsWithoutLabels: number;
  totalDomNodes: number;
  formFieldCount: number;
  interactiveElementCount: number;
  scriptTagCount: number;
  inlineStyleCount: number;
  totalHtmlSizeKB: number;
  // NEW DATA FOR AGENTS
  ogTagsMissing: string[];
  twitterTagsMissing: string[];
  brokenLinks: string[];
}

function analyzePage(html: string, baseUrl: string, linksToCheck: string[] = []): PageMetrics {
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
  let brokenLinks: string[] = [];

  const title = $('title').first().text();
  const titleLength = title ? title.length : 0;
  const hasMetaDescription = $('meta[name="description"]').length > 0;

  // --- SOCIAL & SEO CHECKS ---
  const requiredOgTags = ['og:title', 'og:description', 'og:image', 'og:url'];
  const ogTagsMissing = requiredOgTags.filter(tag => $(`meta[property="${tag}"]`).length === 0);
  
  const requiredTwitterTags = ['twitter:card', 'twitter:title'];
  const twitterTagsMissing = requiredTwitterTags.filter(tag => $(`meta[name="${tag}"]`).length === 0);

  // --- BASIC CHECKS ---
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
    ogTagsMissing,
    twitterTagsMissing,
    brokenLinks,
  };
}

export async function POST(request: NextRequest) {
  try {
    const { url } = await request.json();
    if (!url) return NextResponse.json({ error: 'URL is required' }, { status: 400 });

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

    let mainResponse;
    try {
      mainResponse = await fetch(url, { headers, redirect: 'follow' });
    } catch (e) {
      return NextResponse.json({ error: 'Could not connect to this website. The domain may not exist or is offline.' }, { status: 400 });
    }

    if (!mainResponse.ok) {
      return NextResponse.json({ error: `Website returned error code ${mainResponse.status}. The page does not exist or is blocking access.` }, { status: 400 });
    }

    const mainHtml = await mainResponse.text();

    if (mainHtml.length < 1000) {
      return NextResponse.json({ error: 'Website appears to be empty or invalid.' }, { status: 400 });
    }

    const $ = cheerio.load(mainHtml);
    const pageTitle = $('title').first().text().toLowerCase();
    if (pageTitle.includes('404') || pageTitle.includes('not found') || pageTitle.includes('page not found')) {
      return NextResponse.json({ error: 'This specific page returns a "404 Not Found" error. Please enter a valid, existing page URL.' }, { status: 400 });
    }

    // --- CAPTURE SECURITY HEADERS ---
    const securityHeaders = {
      hsts: mainResponse.headers.get('strict-transport-security'),
      xContentType: mainResponse.headers.get('x-content-type-options'),
      xFrame: mainResponse.headers.get('x-frame-options'),
      csp: mainResponse.headers.get('content-security-policy'),
    };

    const mainMetrics = analyzePage(mainHtml, url);

    // --- CHECK LINK INTEGRITY ---
    const linksToCheck = mainMetrics.internalLinks.slice(0, 5); // Check first 5 internal links
    const linkResults = await Promise.all(
      linksToCheck.map(async (link) => {
        try { 
          const res = await fetch(link, { headers, method: 'HEAD' }); // HEAD is faster
          if (!res.ok) return link; // Return the URL if it's broken
        } catch (e) { return link; }
        return null;
      })
    );
    const brokenLinks = linkResults.filter((l): l is string => l !== null);

    // Aggregate data
    const aggregate = {
      ...mainMetrics,
      brokenLinks,
      securityHeaders,
    };

    return NextResponse.json({ pagesCrawled: 1, metrics: aggregate });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}