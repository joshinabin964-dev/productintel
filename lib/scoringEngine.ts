import { Issue, ScoringSummary } from './reportSchema';

export function calculateReportScore(issues: Issue[]): ScoringSummary {
  let score = 100;
  let critical = 0;
  let major = 0;
  let minor = 0;
  let info = 0;

  // 1. Calculate deductions based on severity
  issues.forEach(issue => {
    switch (issue.severity) {
      case 'Critical':
        score -= 5;
        critical++;
        break;
      case 'Major':
        score -= 2;
        major++;
        break;
      case 'Minor':
        score -= 0.5;
        minor++;
        break;
      case 'Informational':
        info++;
        break;
    }
  });

  // 2. Clamp the score between 0 and 100
  score = Math.max(0, Math.min(100, score));

  // 3. Determine the Quality Classification
  let classification: ScoringSummary['classification'] = 'Excellent';
  if (score < 40) classification = 'Critical';
  else if (score < 65) classification = 'Poor';
  else if (score < 80) classification = 'Average';
  else if (score < 90) classification = 'Good';

  // 4. Return the structured summary
  return {
    overallScore: Math.round(score * 10) / 10, // Keep 1 decimal place
    classification,
    totalIssues: issues.length,
    criticalCount: critical,
    majorCount: major,
    minorCount: minor,
    infoCount: info,
  };
}