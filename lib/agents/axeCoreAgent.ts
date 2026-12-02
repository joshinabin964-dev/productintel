import { Issue } from '../reportSchema';

interface AxeViolation {
  id: string;
  title: string;
  description: string;
  selector: string;
  score: number | null;
}

interface CoreWebVitals {
  lcp: number; // Largest Contentful Paint (ms)
  cls: number; // Cumulative Layout Shift
  inp: number; // Interaction to Next Paint (ms)
}

interface RealToolsMetrics {
  axeViolations: AxeViolation[];
  coreWebVitals: CoreWebVitals;
}

export function runAxeCoreAgent(metrics: RealToolsMetrics, targetUrl: string): Issue[] {
  const issues: Issue[] = [];
  let idCounter = 700;

  // --- RULE 5: CONFIRMED BUGS (From real axe-core engine) ---
  metrics.axeViolations.forEach((violation) => {
    // Determine department based on the type of violation
    let department: 'Accessibility' | 'Performance' | 'Content & SEO' = 'Accessibility';
    let severity: 'Critical' | 'Major' = 'Major';

    if (violation.id === 'color-contrast' || violation.id === 'image-alt' || violation.id === 'label') {
      severity = 'Critical'; // These are hard failures for screen readers
    }

    issues.push({
      id: `issue-${idCounter++}`,
      department,
      severity,
      title: `[CONFIRMED] ${violation.title}`,
      description: violation.description,
      affectedUrl: targetUrl,
      // 🔥 RULE 4: EXACT EVIDENCE (The exact CSS path to the broken element)
      evidence: `Element located at: ${violation.selector}`,
      recommendedFix: `Fix the element at ${violation.selector} to pass the ${violation.id} audit.`,
      userImpact: 'High',
      businessImpact: 'High',
    });
  });

  // --- REAL CORE WEB VITALS (Performance Facts) ---
  const { lcp, cls, inp } = metrics.coreWebVitals;

  // LCP Check (Loading performance)
  if (lcp > 2500) {
    issues.push({
      id: `issue-${idCounter++}`,
      department: 'Performance',
      severity: lcp > 4000 ? 'Critical' : 'Major',
      title: `[CONFIRMED] Slow Largest Contentful Paint (LCP)`,
      description: `The main content takes ${Math.round(lcp)}ms to load. Google recommends under 2500ms.`,
      affectedUrl: targetUrl,
      evidence: `LCP measured at ${Math.round(lcp)}ms`,
      recommendedFix: 'Optimize images, reduce server response time, or remove render-blocking resources.',
      userImpact: 'High',
      businessImpact: 'High',
    });
  }

  // CLS Check (Visual stability)
  if (cls > 0.1) {
    issues.push({
      id: `issue-${idCounter++}`,
      department: 'Performance',
      severity: cls > 0.25 ? 'Critical' : 'Major',
      title: `[CONFIRMED] Layout Shifts Detected (CLS)`,
      description: `Elements are moving around while loading (CLS: ${cls.toFixed(3)}). This causes accidental clicks.`,
      affectedUrl: targetUrl,
      evidence: `CLS measured at ${cls.toFixed(3)}`,
      recommendedFix: 'Always include size attributes on images and video elements, or reserve space with CSS.',
      userImpact: 'High',
      businessImpact: 'Medium',
    });
  }

  // INP Check (Interactivity)
  if (inp > 200) {
    issues.push({
      id: `issue-${idCounter++}`,
      department: 'Performance',
      severity: inp > 500 ? 'Critical' : 'Major',
      title: `[CONFIRMED] Slow Interaction Response (INP)`,
      description: `The page takes ${Math.round(inp)}ms to respond to clicks. Google recommends under 200ms.`,
      affectedUrl: targetUrl,
      evidence: `INP measured at ${Math.round(inp)}ms`,
      recommendedFix: 'Break up long JavaScript tasks and reduce main thread work.',
      userImpact: 'High',
      businessImpact: 'Medium',
    });
  }

  return issues;
}