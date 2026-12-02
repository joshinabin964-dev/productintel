import { Issue } from '../reportSchema';

interface KeyboardMetrics {
  keyboardTraps: number;
}

export function runKeyboardPersonaAgent(metrics: KeyboardMetrics, targetUrl: string): Issue[] {
  const issues: Issue[] = [];
  let idCounter = 1000;

  if (metrics.keyboardTraps > 0) {
    issues.push({
      id: `issue-${idCounter++}`,
      department: 'Accessibility',
      severity: 'Critical',
      title: `[Persona: Keyboard-Only User] Keyboard traps detected`,
      description: `Found ${metrics.keyboardTraps} interactive elements (like custom buttons) that cannot be reached using the Tab key. Mouse users can click them, but keyboard users are locked out.`,
      affectedUrl: targetUrl,
      evidence: `keyboardTraps = ${metrics.keyboardTraps} (div/span with onclick or role="button" missing tabindex)`,
      recommendedFix: 'Add tabindex="0" to all custom interactive elements and ensure they respond to the Enter/Space keys.',
      userImpact: 'High',
      businessImpact: 'High',
    });
  }

  return issues;
}