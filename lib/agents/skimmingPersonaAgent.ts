import { Issue } from '../reportSchema';

interface SkimmingMetrics {
  totalWordCount: number;
  subheadingCount: number;
}

export function runSkimmingPersonaAgent(metrics: SkimmingMetrics, targetUrl: string): Issue[] {
  const issues: Issue[] = [];
  let idCounter = 900;

  // Rule: a "wall of text" = lots of words, almost no subheadings to scan.
  // Skimmers bounce when there's nothing to grab their eye.
  if (metrics.totalWordCount > 500 && metrics.subheadingCount < 3) {
    issues.push({
      id: `issue-${idCounter++}`,
      department: 'UI/UX',
      severity: 'Major',
      title: `[Persona: Skimming Laptop User] Wall of text`,
      description: `The page has ${metrics.totalWordCount} words but only ${metrics.subheadingCount} subheadings. Skimmers scan headlines and buttons — a long block with no structure gets skipped entirely.`,
      affectedUrl: targetUrl,
      evidence: `totalWordCount = ${metrics.totalWordCount}, subheadingCount = ${metrics.subheadingCount} (rule: >500 words needs >=3 subheadings)`,
      recommendedFix: 'Break the copy into short sections with descriptive H2/H3 subheadings every 100-150 words.',
      userImpact: 'High',
      businessImpact: 'Medium',
    });
  }

  // Rule: headings exist but are meaningless to a scanner (e.g. "Section 1").
  // We can't read intent, but we CAN flag when word count is huge yet only ONE subheading exists.
  if (metrics.totalWordCount > 1000 && metrics.subheadingCount <= 1) {
    issues.push({
      id: `issue-${idCounter++}`,
      department: 'UI/UX',
      severity: 'Major',
      title: `[Persona: Skimming Laptop User] No scannable structure`,
      description: `A 1000+ word page with at most one subheading forces linear reading. Skimmers will bounce before reaching the CTA.`,
      affectedUrl: targetUrl,
      evidence: `totalWordCount = ${metrics.totalWordCount}, subheadingCount = ${metrics.subheadingCount}`,
      recommendedFix: 'Add at least 4-6 H2 subheadings that summarize each section so users can jump straight to what they need.',
      userImpact: 'High',
      businessImpact: 'High',
    });
  }

  return issues;
}