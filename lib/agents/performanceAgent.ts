import { Issue } from '../reportSchema';

interface CrawlMetrics {
  totalHtmlSizeKB: number;
  scriptTagCount: number;
  totalDomNodes: number;
}

export function runPerformanceAgent(metrics: CrawlMetrics, targetUrl: string): Issue[] {
  const issues: Issue[] = [];
  let idCounter = 100; // Start at 100 to avoid ID collisions

  if (metrics.totalHtmlSizeKB > 2000) {
    issues.push({
      id: `issue-${idCounter++}`,
      department: 'Performance',
      severity: 'Major',
      title: 'Excessive Page Weight',
      description: 'The raw HTML size is over 2MB, which will cause slow load times on mobile networks.',
      affectedUrl: targetUrl,
      evidence: `Page size is ${Math.round(metrics.totalHtmlSizeKB)}KB`,
      userImpact: 'High',
      businessImpact: 'High',
      recommendedFix: 'Compress images, minify HTML, and remove unused code.'
    });
  }

  if (metrics.scriptTagCount > 15) {
    issues.push({
      id: `issue-${idCounter++}`,
      department: 'Performance',
      severity: 'Major',
      title: 'Excessive JavaScript Files',
      description: 'Loading too many separate script files blocks the main thread.',
      affectedUrl: targetUrl,
      evidence: `Found ${metrics.scriptTagCount} script tags`,
      userImpact: 'Medium',
      businessImpact: 'Medium',
      recommendedFix: 'Bundle scripts together and use defer/async attributes.'
    });
  }

  if (metrics.totalDomNodes > 1500) {
    issues.push({
      id: `issue-${idCounter++}`,
      department: 'Performance',
      severity: 'Minor',
      title: 'Overly Complex DOM Structure',
      description: 'A massive DOM tree slows down browser rendering and increases memory usage.',
      affectedUrl: targetUrl,
      evidence: `Found ${metrics.totalDomNodes} DOM nodes`,
      userImpact: 'Low',
      businessImpact: 'Low',
      recommendedFix: 'Simplify nested divs and remove unused wrapper elements.'
    });
  }

  return issues;
}