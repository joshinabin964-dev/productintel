import { Issue } from '../reportSchema';

interface SecurityHeaders {
  hsts: string | null;
  xContentType: string | null;
  xFrame: string | null;
  csp: string | null;
}

export function runSecurityAgent(headers: SecurityHeaders, targetUrl: string): Issue[] {
  const issues: Issue[] = [];
  let idCounter = 300;

  if (!headers.hsts) {
    issues.push({
      id: `issue-${idCounter++}`, department: 'Security', severity: 'Major',
      title: 'Missing HSTS Header',
      description: 'Strict-Transport-Security is not set. Browsers may allow insecure HTTP downgrade attacks.',
      affectedUrl: targetUrl, evidence: 'Header "Strict-Transport-Security" not found',
      userImpact: 'Medium', businessImpact: 'High',
      recommendedFix: 'Add: Strict-Transport-Security: max-age=31536000; includeSubDomains'
    });
  }
  if (!headers.xFrame) {
    issues.push({
      id: `issue-${idCounter++}`, department: 'Security', severity: 'Major',
      title: 'Missing X-Frame-Options Header',
      description: 'The page can be embedded in a malicious iframe (clickjacking).',
      affectedUrl: targetUrl, evidence: 'Header "X-Frame-Options" not found',
      userImpact: 'Medium', businessImpact: 'High',
      recommendedFix: 'Add: X-Frame-Options: DENY or SAMEORIGIN'
    });
  }
  if (!headers.xContentType) {
    issues.push({
      id: `issue-${idCounter++}`, department: 'Security', severity: 'Minor',
      title: 'Missing X-Content-Type-Options Header',
      description: 'Browsers may MIME-sniff responses, enabling certain XSS vectors.',
      affectedUrl: targetUrl, evidence: 'Header "X-Content-Type-Options" not found',
      userImpact: 'Low', businessImpact: 'Medium',
      recommendedFix: 'Add: X-Content-Type-Options: nosniff'
    });
  }
  if (!headers.csp) {
    issues.push({
      id: `issue-${idCounter++}`, department: 'Security', severity: 'Informational',
      title: 'No Content-Security-Policy',
      description: 'CSP is the strongest XSS defense but is complex to configure. Recommended for production.',
      affectedUrl: targetUrl, evidence: 'Header "Content-Security-Policy" not found',
      userImpact: 'Low', businessImpact: 'Low',
      recommendedFix: 'Define a CSP restricting script-src, object-src, base-uri.'
    });
  }
  return issues;
}