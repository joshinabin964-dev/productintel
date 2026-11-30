import { Issue } from '../reportSchema';

interface SocialMetrics {
  ogTagsMissing: string[];
  twitterTagsMissing: string[];
}

export function runSocialAgent(metrics: SocialMetrics, targetUrl: string): Issue[] {
  const issues: Issue[] = [];
  let idCounter = 400;

  if (metrics.ogTagsMissing.length > 0) {
    issues.push({
      id: `issue-${idCounter++}`, department: 'Content & SEO', severity: 'Major',
      title: 'Missing OpenGraph Metadata',
      description: 'Links shared on Facebook, LinkedIn, Slack show no preview image or title.',
      affectedUrl: targetUrl, evidence: `Missing: ${metrics.ogTagsMissing.join(', ')}`,
      userImpact: 'Medium', businessImpact: 'High',
      recommendedFix: 'Add og:title, og:description, og:image, og:url in the <head>.'
    });
  }
  if (metrics.twitterTagsMissing.length > 0) {
    issues.push({
      id: `issue-${idCounter++}`, department: 'Content & SEO', severity: 'Minor',
      title: 'Missing Twitter Card Metadata',
      description: 'Links shared on X (Twitter) will not render a rich card.',
      affectedUrl: targetUrl, evidence: `Missing: ${metrics.twitterTagsMissing.join(', ')}`,
      userImpact: 'Low', businessImpact: 'Medium',
      recommendedFix: 'Add twitter:card and twitter:title tags.'
    });
  }
  return issues;
}