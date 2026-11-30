import { Issue, ScoringSummary } from './reportSchema';

export function calculateReportScore(issues: Issue[], totalChecksPerformed: number): ScoringSummary {
  // 1. Calculate Pass Rate
  const passedChecks = Math.max(0, totalChecksPerformed - issues.length);
  const rawScore = totalChecksPerformed > 0 ? (passedChecks / totalChecksPerformed) * 100 : 0;
  
  // 2. Count Severities
  let critical = 0, major = 0, minor = 0, info = 0;
  issues.forEach(issue => {
    if (issue.severity === 'Critical') critical++;
    if (issue.severity === 'Major') major++;
    if (issue.severity === 'Minor') minor++;
    if (issue.severity === 'Informational') info++;
  });

  // 3. Determine Classification
  let classification: ScoringSummary['classification'] = 'Excellent';
  if (rawScore < 40) classification = 'Critical';
  else if (rawScore < 65) classification = 'Poor';
  else if (rawScore < 80) classification = 'Average';
  else if (rawScore < 90) classification = 'Good';

  return {
    overallScore: Math.round(rawScore * 10) / 10,
    classification,
    totalIssues: issues.length,
    criticalCount: critical,
    majorCount: major,
    minorCount: minor,
    infoCount: info,
  };
}