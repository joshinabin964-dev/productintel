import { Issue } from '../reportSchema';

interface CrawlMetrics {
  inlineStyleCount: number;
  buttonsWithoutText: number;
}

export function runMaintainabilityAgent(metrics: CrawlMetrics, targetUrl: string): Issue[] {
  const issues: Issue[] = [];
  let idCounter = 200; 

  if (metrics.inlineStyleCount > 20) {
    issues.push({
      id: `issue-${idCounter++}`,
      department: 'Maintainability',
      severity: 'Minor',
      title: 'Excessive Inline Styles',
      description: 'Heavy use of inline styles makes the code difficult to maintain and violates Content Security Policies.',
      affectedUrl: targetUrl,
      evidence: `Found ${metrics.inlineStyleCount} inline style attributes`,
      userImpact: 'Low',
      businessImpact: 'Low',
      recommendedFix: 'Move inline styles to an external CSS stylesheet.'
    });
  }

  if (metrics.buttonsWithoutText > 5) {
    issues.push({
      id: `issue-${idCounter++}`,
      department: 'Maintainability',
      severity: 'Major',
      title: 'Empty Interactive Elements',
      description: 'Buttons or links with no text or images are confusing for users and bad for SEO.',
      affectedUrl: targetUrl,
      evidence: `Found ${metrics.buttonsWithoutText} empty buttons/links`,
      userImpact: 'Medium',
      businessImpact: 'Medium',
      recommendedFix: 'Add descriptive text or aria-labels to all interactive elements.'
    });
  }

  return issues;
}