import { NextRequest, NextResponse } from 'next/server';
import * as cheerio from 'cheerio';
import { URL } from 'url';

interface LighthouseViolation {
  id: string;
  title: string;
  description: string;
  selector: string;
  score: number | null;
}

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
  ogTagsMissing: string[];
  twitterTagsMissing: string[];
  brokenLinks: string[];
  securityHeaders: { hsts: string | null; xContentType: string | null; xFrame: string | null; csp: string | null };
  trackerCount: number;
  hasCookieBanner: boolean;
  exposedEmails: string[];
  lighthouseScore: number;
  axeViolations: LighthouseViolation[];
  coreWebVitals: { lcp: number; cls: number; inp: number };
  totalWordCount: number;
  subheadingCount: number;
  keyboardTraps: number;
  complexWordRatio: number;
  missingTrustLinks: string[];
  internalLinks: string[];
  pageScreenshotDesktop: string | null;
  pageScreenshotMobile: string | null;
}

function analyzePage(html: string, baseUrl: string): PageMetrics {
  const $ = cheerio.load(html);
  const bodyText = $('body').text().toLowerCase();

  let imagesWithoutAlt = 0, buttonsWithoutText = 0, inputsWithoutLabels = 0;
  let headingHierarchyErrors = 0, h1Count = 0, formFieldCount = 0, interactiveElementCount = 0;
  let scriptTagCount = 0, inlineStyleCount = 0, trackerCount = 0;
  let internalLinks: string[] = [];

  const title = $('title').first().text();
  const titleLength = title ? title.length : 0;
  const hasMetaDescription = $('meta[name="description"]').length > 0;

  const requiredOgTags = ['og:title', 'og:description', 'og:image', 'og:url'];
  const ogTagsMissing = requiredOgTags.filter(tag => $(`meta[property="${tag}"]`).length === 0);
  const requiredTwitterTags = ['twitter:card', 'twitter:title'];
  const twitterTagsMissing = requiredTwitterTags.filter(tag => $(`meta[name="${tag}"]`).length === 0);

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

  const totalWordCount = bodyText.split(/\s+/).filter(Boolean).length;
  const subheadingCount = $('h2, h3, h4, h5, h6').length;
  const keyboardTraps = $('div[onclick]:not([tabindex]), span[onclick]:not([tabindex]), div[role="button"]:not([tabindex]), span[role="button"]:not([tabindex])').length;

  const longWords = bodyText.split(/\s+/).filter(w => w.length > 10).length;
  const complexWordRatio = totalWordCount > 0 ? longWords / totalWordCount : 0;

  const trustKeywords = ['privacy', 'terms', 'contact'];
  const foundTrustLinks = new Set<string>();
  $('a').each((_, el) => {
    const text = $(el).text().toLowerCase();
    trustKeywords.forEach(kw => {
      if (text.includes(kw)) foundTrustLinks.add(kw);
    });
  });
  const missingTrustLinks = trustKeywords.filter(kw => !foundTrustLinks.has(kw));

  const totalDomNodes = $('*').length;
  $('a, button, input, textarea, select, [onclick], [role="button"]').each(() => interactiveElementCount++);
  scriptTagCount = $('script').length;
  inlineStyleCount = $('[style]').length;
  const totalHtmlSizeKB = html.length / 1024;

  const trackerKeywords = ['google-analytics', 'gtag', 'facebook', 'fbevents', 'hotjar', 'mixpanel', 'segment', 'googletagmanager'];
  $('script[src]').each((_, el) => {
    const src = $(el).attr('src')?.toLowerCase() || '';
    if (trackerKeywords.some(k => src.includes(k))) trackerCount++;
  });

  const hasCookieBanner = (bodyText.includes('cookie') && (bodyText.includes('consent') || bodyText.includes('accept'))) ||
                          $('[id*="cookie"], [class*="cookie"], [id*="consent"], [class*="consent"]').length > 0;

  const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  const rawEmails = bodyText.match(emailRegex) || [];
  const exposedEmails = rawEmails.filter(e => !e.includes('schema.org') && !e.includes('w3.org') && !e.includes('example.com')).slice(0, 5);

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
    titleLength, hasMetaDescription, h1Count, headingHierarchyErrors, imagesWithoutAlt,
    buttonsWithoutText, inputsWithoutLabels, totalDomNodes, formFieldCount, interactiveElementCount,
    scriptTagCount, inlineStyleCount, totalHtmlSizeKB, ogTagsMissing, twitterTagsMissing,
    brokenLinks: [],
    securityHeaders: { hsts: null, xContentType: null, xFrame: null, csp: null },
    trackerCount, hasCookieBanner, exposedEmails,
    lighthouseScore: 0, axeViolations: [], coreWebVitals: { lcp: 0, cls: 0, inp: 0 },
    totalWordCount, subheadingCount,
    keyboardTraps,
    complexWordRatio,
    missingTrustLinks,
    internalLinks,
    pageScreenshotDesktop: null,
    pageScreenshotMobile: null,
  };
}

// 🔥 Comprehensive screenshot extractor that checks all known locations
function extractScreenshot(lighthouseResult: any): string | null {
  if (!lighthouseResult) return null;

  // Method 1: Check audits['final-screenshot'].details.data
  const finalScreenshot = lighthouseResult.audits?.['final-screenshot'];
  if (finalScreenshot?.details?.data) {
    return finalScreenshot.details.data;
  }

  // Method 2: Check audits['screenshot'].details.data
  const screenshot = lighthouseResult.audits?.['screenshot'];
  if (screenshot?.details?.data) {
    return screenshot.details.data;
  }

  // Method 3: Check top-level screenshots array
  if (lighthouseResult.screenshots?.[0]?.data) {
    return lighthouseResult.screenshots[0].data;
  }

  // Method 4: Check audits['final-screenshot'].dataUrl (older format)
  if (finalScreenshot?.dataUrl) {
    return finalScreenshot.dataUrl;
  }

  // Method 5: Log the structure for debugging
  console.log('📸 Screenshot not found. Available audit keys:', Object.keys(lighthouseResult.audits || {}).filter(k => k.includes('screenshot')));
  console.log('📸 Top-level keys:', Object.keys(lighthouseResult));

  return null;
}

export async function POST(request: NextRequest) {
  try {
    const { url } = await request.json();
    if (!url) return NextResponse.json({ error: 'URL is required' }, { status: 400 });

    let parsed;
    try {
      parsed = new URL(url);
      if (!parsed.protocol.startsWith('http')) return NextResponse.json({ error: 'URL must start with http:// or https://' }, { status: 400 });
    } catch { return NextResponse.json({ error: 'Invalid URL format.' }, { status: 400 }); }

    const baseUrl = parsed.origin;
    const headers = { 'User-Agent': 'ProductIntel-Bot/1.0' };

    let mainResponse;
    try { mainResponse = await fetch(url, { headers, redirect: 'follow' }); }
    catch (e) { return NextResponse.json({ error: 'Could not connect to this website.' }, { status: 400 }); }

    if (!mainResponse.ok) return NextResponse.json({ error: `Website returned error code ${mainResponse.status}.` }, { status: 400 });
    const mainHtml = await mainResponse.text();
    if (mainHtml.length < 1000) return NextResponse.json({ error: 'Website appears to be empty.' }, { status: 400 });

    const $ = cheerio.load(mainHtml);
    const pageTitle = $('title').first().text().toLowerCase();
    if (pageTitle.includes('404') || pageTitle.includes('not found')) return NextResponse.json({ error: 'Page returns a 404 error.' }, { status: 400 });

    const mainMetrics = analyzePage(mainHtml, url);

    mainMetrics.securityHeaders = {
      hsts: mainResponse.headers.get('strict-transport-security'),
      xContentType: mainResponse.headers.get('x-content-type-options'),
      xFrame: mainResponse.headers.get('x-frame-options'),
      csp: mainResponse.headers.get('content-security-policy'),
    };

    const linksToCheck = mainMetrics.internalLinks.slice(0, 5);
    const linkResults = await Promise.all(linksToCheck.map(async (link) => {
      try { const res = await fetch(link, { headers, method: 'HEAD' }); if (!res.ok) return link; } catch (e) { return link; }
      return null;
    }));
    mainMetrics.brokenLinks = linkResults.filter((l): l is string => l !== null);

    // 🔥 PageSpeed with API key
    const psKey = process.env.PAGESPEED_API_KEY;
    const fetchPageSpeed = async (strategy: 'mobile' | 'desktop') => {
      let pageSpeedUrl = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(url)}&strategy=${strategy}&category=performance&category=accessibility`;
      if (psKey) pageSpeedUrl += `&key=${psKey}`;
      const res = await fetch(pageSpeedUrl);
      if (!res.ok) {
        const errText = await res.text();
        console.error(`PageSpeed ${strategy} failed (${res.status}):`, errText.slice(0, 200));
        return null;
      }
      const data = await res.json();
      return data.lighthouseResult || null;
    };

    try {
      const [mobileLH, desktopLH] = await Promise.all([
        fetchPageSpeed('mobile'),
        fetchPageSpeed('desktop'),
      ]);

      if (mobileLH) {
        mainMetrics.lighthouseScore = Math.round((mobileLH.categories?.accessibility?.score ?? 0) * 100);

        const axeAudits = [
          'color-contrast', 'image-alt', 'label', 'link-name', 'list',
          'listitem', 'meta-viewport', 'document-title', 'html-has-lang'
        ];
        mainMetrics.axeViolations = axeAudits
          .filter(auditId => mobileLH.audits[auditId] && mobileLH.audits[auditId].score === 0)
          .map(auditId => {
            const audit = mobileLH.audits[auditId];
            const selector = audit.details?.items?.[0]?.node?.selector || 'Unknown element';
            return { id: auditId, title: audit.title, description: audit.description, selector, score: audit.score };
          });

        const m = mobileLH.audits;
        mainMetrics.coreWebVitals = {
          lcp: m['largest-contentful-paint']?.numericValue || 0,
          cls: m['cumulative-layout-shift']?.numericValue || 0,
          inp: m['interaction-to-next-paint']?.numericValue || 0
        };
        
        // 🔥 Use comprehensive extractor
        mainMetrics.pageScreenshotMobile = extractScreenshot(mobileLH);
        console.log('📱 Mobile screenshot extracted:', mainMetrics.pageScreenshotMobile ? 'YES' : 'NO');
      }

      if (desktopLH) {
        // 🔥 Use comprehensive extractor
        mainMetrics.pageScreenshotDesktop = extractScreenshot(desktopLH);
        console.log('🖥️ Desktop screenshot extracted:', mainMetrics.pageScreenshotDesktop ? 'YES' : 'NO');
      }
    } catch (e: any) {
      console.error('PageSpeed API failed, continuing with static checks:', e.message);
    }

    return NextResponse.json({ pagesCrawled: 1, metrics: mainMetrics });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}