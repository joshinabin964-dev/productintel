// --- REAL DOM CRAWLER ---
// Extracts structural, mathematical metrics from raw HTML.
// This replaces static screenshot analysis with dynamic DOM parsing.

export interface DOMMetrics {
  // SEO & Content
  titleLength: number;
  hasMetaDescription: boolean;
  h1Count: number;
  headingHierarchyErrors: number;
  
  // Accessibility (WCAG Proxies)
  imagesWithoutAlt: number;
  buttonsWithoutText: number;
  inputsWithoutLabels: number;
  
  // UI/UX & Friction
  totalDomNodes: number;
  formFieldCount: number;
  interactiveElementCount: number;
  
  // Performance Proxies
  scriptTagCount: number;
  inlineStyleCount: number;
  totalHtmlSizeKB: number;
}

export function crawlHTML(htmlString: string): DOMMetrics {
  // Use the browser's native DOMParser to build a real document tree
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlString, 'text/html');
  
  // 1. SEO & Content Metrics
  const title = doc.querySelector('title');
  const titleLength = title ? title.textContent?.length || 0 : 0;
  const hasMetaDescription = !!doc.querySelector('meta[name="description"]');
  
  const headings = Array.from(doc.querySelectorAll('h1, h2, h3, h4, h5, h6'));
  const h1Count = headings.filter(h => h.tagName === 'H1').length;
  
  let headingHierarchyErrors = 0;
  // Check for skipped levels (e.g., H1 followed immediately by H3)
  for (let i = 1; i < headings.length; i++) {
    const currentLevel = parseInt(headings[i].tagName.charAt(1));
    const prevLevel = parseInt(headings[i-1].tagName.charAt(1));
    if (currentLevel > prevLevel + 1) headingHierarchyErrors++;
  }

  // 2. Accessibility Metrics (Strict WCAG Proxies)
  const images = Array.from(doc.querySelectorAll('img'));
  const imagesWithoutAlt = images.filter(img => !img.hasAttribute('alt') || img.getAttribute('alt') === '').length;
  
  const buttons = Array.from(doc.querySelectorAll('button, a'));
  const buttonsWithoutText = buttons.filter(btn => btn.textContent?.trim() === '' && !btn.querySelector('img')).length;
  
  const inputs = Array.from(doc.querySelectorAll('input, textarea, select'));
  const inputsWithoutLabels = inputs.filter(input => {
    const id = input.id;
    const hasAriaLabel = input.hasAttribute('aria-label');
    const hasLabel = id ? !!doc.querySelector(`label[for="${id}"]`) : false;
    return !hasLabel && !hasAriaLabel;
  }).length;

  // 3. UI/UX & Friction Metrics
  const totalDomNodes = doc.querySelectorAll('*').length;
  const formFieldCount = inputs.length;
  const interactiveElementCount = doc.querySelectorAll('a, button, input, textarea, select, [onclick], [role="button"]').length;

  // 4. Performance Proxies (Static Analysis)
  const scriptTagCount = doc.querySelectorAll('script').length;
  const inlineStyleCount = doc.querySelectorAll('[style]').length;
  const totalHtmlSizeKB = new Blob([htmlString]).size / 1024;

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
    totalHtmlSizeKB
  };
}