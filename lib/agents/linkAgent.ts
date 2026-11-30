import { Issue } from '../reportSchema';

export function runLinkAgent(brokenLinks: string[], targetUrl: string): Issue[] {
  const issues: Issue[] = [];
  let idCounter = 500;

  if (brokenLinks.length > 0) {
    issues.push({
      id: `issue-${idCounter++}`, department: 'Functional', severity: 'Critical',
      title: 'Broken Internal Links',
      description: 'Internal links returning 404/500 trap users and destroy crawl equity.',
      affectedUrl: targetUrl,
      evidence: `${brokenLinks.length} broken: ${brokenLinks.slice(0, 3).join(', ')}${brokenLinks.length > 3 ? '…' : ''}`,
      userImpact: 'High', businessImpact: 'High',
      recommendedFix: 'Fix or remove the broken hrefs listed in the evidence.'
    });
  }
  return issues;
}