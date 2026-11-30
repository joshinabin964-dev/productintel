// The 4 levels of severity based on your spec
export type Severity = 'Critical' | 'Major' | 'Minor' | 'Informational';

// The 12 Departments from your spec
export type Department = 
  | 'Functional' 
  | 'UI/UX' 
  | 'Performance' 
  | 'Compatibility' 
  | 'Accessibility' 
  | 'API & Integration' 
  | 'Database & Data' 
  | 'User Journey' 
  | 'Content & SEO' 
  | 'Verification'
  | 'Security'
  | 'Maintainability';

// The exact shape of a single finding/defect
export interface Issue {
  id: string;
  department: Department;
  severity: Severity;
  title: string;
  description: string;
  affectedUrl?: string;
  expectedBehavior?: string;
  actualBehavior?: string;
  evidence: string; // The mathematical proof
  recommendedFix?: string; // The code or action to fix it
  userImpact: 'High' | 'Medium' | 'Low';
  businessImpact: 'High' | 'Medium' | 'Low';
}

// The shape of the final calculated score (Sections 2, 3, 4 of your report)
export interface ScoringSummary {
  overallScore: number; // 0 to 100
  classification: 'Excellent' | 'Good' | 'Average' | 'Poor' | 'Critical';
  totalIssues: number;
  criticalCount: number;
  majorCount: number;
  minorCount: number;
  infoCount: number;
}