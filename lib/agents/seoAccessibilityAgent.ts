import { Issue } from '../reportSchema';

// This interface matches the aggregate object returned by our /api/crawl route
interface CrawlMetrics {
  titleLength: number;
  hasMetaDescription: boolean;
  h1Count: number;
  headingHierarchyErrors: number;
  imagesWithoutAlt: number;
  inputsWithoutLabels: number;
}

export function runSeoAccessibilityAgent(metrics: CrawlMetrics, targetUrl: string): Issue[] {
  const issues: Issue[] = [];
  let idCounter = 1;

  // --- SEO CHECKS ---
  
  if (metrics.titleLength === 0) {
    issues.push({
      id: `issue-${idCounter++}`,
      department: 'Content & SEO',
      severity: 'Critical',
      title: 'Missing Page Title',
      description: 'The page has no <title> tag. This is crucial for search engines and browser tabs.',
      affectedUrl: targetUrl,
      evidence: 'titleLength is 0',
      userImpact: 'High',
      businessImpact: 'High',
      recommendedFix: 'Add a unique <title> tag (50-60 chars) inside the <head>.'
    });
  } else if (metrics.titleLength > 60) {
    issues.push({
      id: `issue-${idCounter++}`,
      department: 'Content & SEO',
      severity: 'Minor',
      title: 'Title Tag Too Long',
      description: 'Title exceeds 60 characters and may be truncated in search results.',
      affectedUrl: targetUrl,
      evidence: `Length is ${metrics.titleLength} characters`,
      userImpact: 'Low',
      businessImpact: 'Low',
      recommendedFix: 'Shorten the title tag to under 60 characters.'
    });
  }

  if (!metrics.hasMetaDescription) {
    issues.push({
      id: `issue-${idCounter++}`,
      department: 'Content & SEO',
      severity: 'Major',
      title: 'Missing Meta Description',
      description: 'No meta description found. Search engines will generate a random snippet.',
      affectedUrl: targetUrl,
      evidence: 'hasMetaDescription is false',
      userImpact: 'Medium',
      businessImpact: 'Medium',
      recommendedFix: 'Add a <meta name="description" content="..."> tag (150-160 chars).'
    });
  }

  if (metrics.h1Count === 0) {
    issues.push({
      id: `issue-${idCounter++}`,
      department: 'Content & SEO',
      severity: 'Critical',
      title: 'Missing H1 Tag',
      description: 'No main heading found. Every page should have exactly one H1.',
      affectedUrl: targetUrl,
      evidence: 'h1Count is 0',
      userImpact: 'High',
      businessImpact: 'High',
      recommendedFix: 'Add a single <h1> tag that describes the main topic of the page.'
    });
  } else if (metrics.h1Count > 1) {
    issues.push({
      id: `issue-${idCounter++}`,
      department: 'Content & SEO',
      severity: 'Major',
      title: 'Multiple H1 Tags',
      description: 'Multiple H1 tags dilute SEO focus and confuse screen readers.',
      affectedUrl: targetUrl,
      evidence: `Found ${metrics.h1Count} H1 tags`,
      userImpact: 'Medium',
      businessImpact: 'Medium',
      recommendedFix: 'Ensure only one <h1> exists. Change others to <h2> or <h3>.'
    });
  }

  // --- ACCESSIBILITY CHECKS ---

  if (metrics.imagesWithoutAlt > 0) {
    issues.push({
      id: `issue-${idCounter++}`,
      department: 'Accessibility',
      severity: 'Critical',
      title: 'Images Missing Alt Text',
      description: 'Screen readers cannot interpret images without alt text.',
      affectedUrl: targetUrl,
      evidence: `${metrics.imagesWithoutAlt} images missing alt attributes`,
      userImpact: 'High',
      businessImpact: 'High',
      recommendedFix: 'Add descriptive alt attributes to all <img> tags.'
    });
  }

  if (metrics.inputsWithoutLabels > 0) {
    issues.push({
      id: `issue-${idCounter++}`,
      department: 'Accessibility',
      severity: 'Major',
      title: 'Form Inputs Missing Labels',
      description: 'Form fields without labels are inaccessible to keyboard and screen reader users.',
      affectedUrl: targetUrl,
      evidence: `${metrics.inputsWithoutLabels} inputs missing labels`,
      userImpact: 'High',
      businessImpact: 'Medium',
      recommendedFix: 'Add <label for="id"> or aria-label to all inputs.'
    });
  }

  if (metrics.headingHierarchyErrors > 0) {
    issues.push({
      id: `issue-${idCounter++}`,
      department: 'Accessibility',
      severity: 'Minor',
      title: 'Heading Hierarchy Violation',
      description: 'Headings skip levels (e.g., jumping from H2 to H4).',
      affectedUrl: targetUrl,
      evidence: `${metrics.headingHierarchyErrors} hierarchy errors detected`,
      userImpact: 'Medium',
      businessImpact: 'Low',
      recommendedFix: 'Ensure headings follow a logical order (H1 -> H2 -> H3).'
    });
  }

  return issues;
}