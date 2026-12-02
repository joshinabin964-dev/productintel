import { Issue } from '../reportSchema';

interface NonNativeMetrics {
  complexWordRatio: number;
}

export function runNonNativePersonaAgent(metrics: NonNativeMetrics, targetUrl: string): Issue[] {
  const issues: Issue[] = [];
  let idCounter = 1100;

  if (metrics.complexWordRatio > 0.15) {
    issues.push({
      id: `issue-${idCounter++}`,
      department: 'Content & SEO',
      severity: 'Major',
      title: `[Persona: Non-Native English Reader] Overly complex copy`,
      description: `${Math.round(metrics.complexWordRatio * 100)}% of words on this page are longer than 10 characters. Non-native speakers and skimmers struggle with dense vocabulary, leading to high bounce rates.`,
      affectedUrl: targetUrl,
      evidence: `complexWordRatio = ${metrics.complexWordRatio.toFixed(2)} (threshold: 0.15)`,
      recommendedFix: 'Simplify vocabulary. Use shorter, common words (e.g., use "use" instead of "utilize", "help" instead of "facilitate").',
      userImpact: 'Medium',
      businessImpact: 'Medium',
    });
  }

  return issues;
}