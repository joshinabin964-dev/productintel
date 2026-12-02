import { Issue } from '../reportSchema';

interface PrivacyMetrics {
  trackerCount: number;
  hasCookieBanner: boolean;
  exposedEmails: string[];
}

export function runPrivacyAgent(metrics: PrivacyMetrics, targetUrl: string): Issue[] {
  const issues: Issue[] = [];
  let idCounter = 600;

  if (metrics.trackerCount > 0) {
    issues.push({
      id: `issue-${idCounter++}`, department: 'Privacy', severity: 'Informational',
      title: 'Third-Party Trackers Detected',
      description: 'External tracking scripts (Google, Facebook, etc.) are loading. Ensure this is disclosed in your privacy policy.',
      affectedUrl: targetUrl,
      evidence: `Found ${metrics.trackerCount} known tracking scripts`,
      userImpact: 'Low', businessImpact: 'Medium',
      recommendedFix: 'Audit all third-party scripts and ensure GDPR/CCPA compliance.'
    });
  }

  if (!metrics.hasCookieBanner) {
    issues.push({
      id: `issue-${idCounter++}`, department: 'Privacy', severity: 'Major',
      title: 'Missing Cookie Consent Banner',
      description: 'No visible cookie consent mechanism detected. This is a violation of GDPR and CCPA if you use cookies.',
      affectedUrl: targetUrl,
      evidence: 'No text containing "cookie" and "consent" or "accept" found in the body.',
      userImpact: 'Medium', businessImpact: 'High',
      recommendedFix: 'Implement a compliant cookie consent banner (e.g., Cookiebot, OneTrust).'
    });
  }

  if (metrics.exposedEmails.length > 0) {
    issues.push({
      id: `issue-${idCounter++}`, department: 'Privacy', severity: 'Minor',
      title: 'Exposed Email Addresses in HTML',
      description: 'Raw email addresses found in the source code. Spambots can scrape these for spam lists.',
      affectedUrl: targetUrl,
      evidence: `Found emails: ${metrics.exposedEmails.slice(0, 3).join(', ')}...`,
      userImpact: 'Low', businessImpact: 'Low',
      recommendedFix: 'Use contact forms or obfuscate emails (e.g., user [at] domain [dot] com).'
    });
  }

  return issues;
}