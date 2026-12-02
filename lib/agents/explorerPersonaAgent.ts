import { Issue } from '../reportSchema';

interface ExplorerMetrics {
  missingTrustLinks: string[];
}

export function runExplorerPersonaAgent(metrics: ExplorerMetrics, targetUrl: string): Issue[] {
  const issues: Issue[] = [];
  let idCounter = 1200;

  if (metrics.missingTrustLinks.length > 0) {
    issues.push({
      id: `issue-${idCounter++}`,
      department: 'User Journey',
      severity: 'Major',
      title: `[Persona: Persistent Explorer] Missing trust links`,
      description: `The Persistent Explorer looks for standard trust signals before engaging. Missing links for: ${metrics.missingTrustLinks.join(', ')}. This creates a trust deficit and increases bounce rate.`,
      affectedUrl: targetUrl,
      evidence: `missingTrustLinks = [${metrics.missingTrustLinks.join(', ')}]`,
      recommendedFix: 'Add visible links to your Privacy Policy, Terms of Service, and Contact page in the footer or main navigation.',
      userImpact: 'Medium',
      businessImpact: 'High',
    });
  }

  return issues;
}