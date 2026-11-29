// --- AGENT CORE & DEPARTMENT DEFINITIONS ---
// Based on the 1,000-Agent Technical Specification

import { calculateBayesianConfidence, calculateF1, calculatePrecision, calculateRecall } from './mathEngine';

// 1. THE AGENT PROFILE (As per spec)
export interface AgentProfile {
  id: string;
  department: string;
  specialization: string;
  systemInstructions: string;
  testingMethodology: string;
  requiredInput: string[];
  toolPermissions: string[];
  expectedOutput: string;
  
  // Historical Metrics (Calculated dynamically)
  historicalPrecision: number; 
  historicalRecall: number;
  reproducibilityScore: number;
  
  // State
  evidenceRecords: string[];
  executionHistory: { pass: number; fail: number };
}

// 2. THE 10 SPECIALISED DEPARTMENTS
export const DEPARTMENTS = [
  {
    id: 'ui-ux',
    name: 'UI/UX Testing',
    agents: 100,
    specialization: 'Visual Hierarchy & Cognitive Load',
    methodology: 'Analyzes DOM element density, whitespace ratios, and focal point contrast using colorimetric math.',
    input: ['DOM Tree', 'Computed CSS Styles', 'Viewport Dimensions'],
    permissions: ['Read DOM', 'Read CSSOM'],
    output: 'Cognitive Load Score (0-10), Whitespace Ratio (%)'
  },
  {
    id: 'functional',
    name: 'Functional Testing',
    agents: 100,
    specialization: 'State Transitions & Event Handling',
    methodology: 'Simulates user event streams (clicks, inputs) and verifies expected state changes in the application store.',
    input: ['Event Listeners', 'State Store', 'Form Schemas'],
    permissions: ['Dispatch Events', 'Read State'],
    output: 'Event Success Rate (%), Broken Link Count'
  },
  {
    id: 'performance',
    name: 'Performance Testing',
    agents: 100,
    specialization: 'Render Blocking & Resource Loading',
    methodology: 'Calculates Critical Rendering Path length, identifies render-blocking resources, and computes Time to Interactive (TTI) proxies.',
    input: ['Resource Timing API', 'DOM Nodes', 'Script Tags'],
    permissions: ['Read Performance Entries'],
    output: 'Render Blocking Count, Total Payload Weight (KB)'
  },
  {
    id: 'compatibility',
    name: 'Compatibility Testing',
    agents: 100,
    specialization: 'Cross-Browser & Device Parity',
    methodology: 'Checks for deprecated APIs, missing vendor prefixes, and responsive breakpoint failures.',
    input: ['User Agent String', 'CSS Media Queries', 'API Usage'],
    permissions: ['Read Navigator', 'Read CSS Rules'],
    output: 'Deprecated API Count, Breakpoint Failures'
  },
  {
    id: 'accessibility',
    name: 'Accessibility Testing',
    agents: 100,
    specialization: 'WCAG 2.1 Compliance',
    methodology: 'Computes contrast ratios (WCAG AA/AAA), verifies ARIA label presence, and checks heading hierarchy (H1-H6).',
    input: ['DOM Tree', 'Computed Colors', 'ARIA Attributes'],
    permissions: ['Read DOM', 'Compute Contrast'],
    output: 'WCAG Violations Count, Contrast Failures'
  },
  {
    id: 'api',
    name: 'API Testing',
    agents: 100,
    specialization: 'Endpoint Reliability & Schema Validation',
    methodology: 'Intercepts network requests, validates JSON schemas against OpenAPI specs, and measures latency percentiles (p95, p99).',
    input: ['Network Requests', 'OpenAPI Spec', 'Response Payloads'],
    permissions: ['Read Network Tab', 'Validate JSON'],
    output: 'Failed Requests (%), Schema Mismatches, p95 Latency (ms)'
  },
  {
    id: 'database',
    name: 'Database Testing',
    agents: 100,
    specialization: 'Query Efficiency & Data Integrity',
    methodology: 'Analyzes ORM query logs for N+1 problems, checks index usage, and verifies foreign key constraints.',
    input: ['Query Logs', 'Schema Definition', 'Execution Plans'],
    permissions: ['Read Query Logs', 'Analyze Plans'],
    output: 'N+1 Query Count, Missing Indexes'
  },
  {
    id: 'journey',
    name: 'User Journey Testing',
    agents: 100,
    specialization: 'Conversion Funnel Friction',
    methodology: 'Maps the shortest path to conversion and calculates the "Effort Heuristic" (number of clicks/inputs required).',
    input: ['Navigation Graph', 'Form Fields', 'CTA Locations'],
    permissions: ['Trace Navigation', 'Count Inputs'],
    output: 'Clicks to Convert, Form Field Count, Drop-off Risk Score'
  },
  {
    id: 'seo',
    name: 'Content & SEO Testing',
    agents: 100,
    specialization: 'Search Engine Crawlability',
    methodology: 'Verifies meta tag completeness, checks canonical URL presence, and analyzes heading keyword density.',
    input: ['<head> Tags', 'Heading Structure', 'Body Text'],
    permissions: ['Read Meta Tags', 'Analyze Text'],
    output: 'Missing Meta Tags, Heading Hierarchy Errors'
  },
  {
    id: 'verification',
    name: 'Independent Verification',
    agents: 100,
    specialization: 'Result Auditing & False Positive Reduction',
    methodology: 'Re-runs failed tests from other departments using deterministic seeds to confirm defects are not flaky.',
    input: ['Failed Test Logs', 'Execution History'],
    permissions: ['Re-run Tests', 'Access History'],
    output: 'Verified Defects, False Positive Rate (%)'
  }
];

// 3. AGENT FACTORY (Creates a specific agent with historical tracking)
export function createAgent(deptId: string, agentNumber: number): AgentProfile {
  const dept = DEPARTMENTS.find(d => d.id === deptId);
  if (!dept) throw new Error(`Department ${deptId} not found`);

  return {
    id: `${deptId}-agent-${agentNumber.toString().padStart(3, '0')}`,
    department: dept.name,
    specialization: dept.specialization,
    systemInstructions: `You are a ${dept.specialization} expert. Use ${dept.methodology} to evaluate the provided input.`,
    testingMethodology: dept.methodology,
    requiredInput: dept.input,
    toolPermissions: dept.permissions,
    expectedOutput: dept.output,
    
    // Initial historical baselines (will update as tests run)
    historicalPrecision: 0.85, 
    historicalRecall: 0.80,
    reproducibilityScore: 0.95,
    
    evidenceRecords: [],
    executionHistory: { pass: 0, fail: 0 }
  };
}

// 4. ORCHESTRATOR HELPER (Calculates real metrics for a department)
export function calculateDepartmentMetrics(passes: number, failures: number) {
  const precision = calculatePrecision(passes, failures); // Simplified for demo
  const recall = calculateRecall(passes, failures);       // Simplified for demo
  const f1 = calculateF1(precision, recall);
  const confidence = calculateBayesianConfidence(passes, failures);
  
  return { precision, recall, f1, confidence };
}