import { Issue } from '../reportSchema';

interface ImpatientMetrics {
  formFieldCount: number;
  interactiveElementCount: number;
}

export function runImpatientPersonaAgent(metrics: ImpatientMetrics, targetUrl: string): Issue[] {
  const issues: Issue[] = [];
  let idCounter = 800;

  if (metrics.formFieldCount > 5) {
    issues.push({
      id: `issue-${idCounter++}`,
      department: 'User Journey',
      severity: 'Major',
      title: `[Persona: Impatient Shopper] Overloaded form`,
      description: `The form has ${metrics.formFieldCount} fields. Impatient users abandon forms longer than 5 fields before finishing.`,
      affectedUrl: targetUrl,
      evidence: `formFieldCount = ${metrics.formFieldCount} (threshold: 5)`,
      recommendedFix: 'Cut the form to 5 fields or split it into a 2-step wizard.',
      userImpact: 'High',
      businessImpact: 'High',
    });
  }

  if (metrics.interactiveElementCount > 60) {
    issues.push({
      id: `issue-${idCounter++}`,
      department: 'User Journey',
      severity: 'Minor',
      title: `[Persona: Impatient Shopper] Decision paralysis`,
      description: `The page exposes ${metrics.interactiveElementCount} clickable elements. Impatient users freeze when there is no single obvious next action.`,
      affectedUrl: targetUrl,
      evidence: `interactiveElementCount = ${metrics.interactiveElementCount} (threshold: 60)`,
      recommendedFix: 'Reduce visible actions and make the primary CTA the most prominent element.',
      userImpact: 'Medium',
      businessImpact: 'Medium',
    });
  }

  return issues;
}