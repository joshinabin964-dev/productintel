import { DOMMetrics } from './domCrawler';
import { calculateBayesianConfidence, calculateF1, calculatePrecision, calculateRecall, calculateEffectiveSampleSize } from './mathEngine';

export interface BayesianResult {
  mean: number;
  lowerBound: number;
  upperBound: number;
}

export interface DepartmentMetrics {
  precision: number;
  recall: number;
  f1: number; // Changed from f1Score to match math engine
  confidence: BayesianResult;
}

export interface DepartmentResult extends DepartmentMetrics {
  departmentId: string;
  departmentName: string;
  agentsDeployed: number;
  defectsFound: number;
  evidence: string[];
}

export interface OrchestrationReport {
  totalAgentsDeployed: number;
  totalDefectsFound: number;
  overallPrecision: number;
  overallRecall: number;
  overallF1: number;
  overallConfidence: BayesianResult;
  effectiveSampleSize: number;
  departmentResults: DepartmentResult[];
}

function calculateDepartmentMetrics(tp: number, fp: number): DepartmentMetrics {
  const precision = calculatePrecision(tp, fp);
  const recall = calculateRecall(tp, 0); // FN is 0 in this simulation
  const f1 = calculateF1(precision, recall);
  const confidence = calculateBayesianConfidence(100 - tp, tp);
  return { precision, recall, f1, confidence };
}

function simulateDetection(metricValue: number, severity: number, agentCount: number) {
  let tp = 0;
  let fp = 0;
  const evidence: string[] = [];

  if (metricValue > 0) {
    const detectionRate = Math.min(1, severity * 0.8); 
    tp = Math.floor(agentCount * detectionRate);
    evidence.push(`Detected ${metricValue} instances of structural friction.`);
  }
  fp = Math.floor(agentCount * 0.05); 
  return { tp, fp, evidence };
}

export function executeOrchestration(metrics: DOMMetrics): OrchestrationReport {
  const departmentResults: DepartmentResult[] = [];
  let totalTP = 0;
  let totalFP = 0;
  let totalFN = 0;

  const uiUxAgents = 100;
  const uiUxDefects = Math.floor(metrics.totalDomNodes / 500) + Math.floor(metrics.interactiveElementCount / 20);
  const uiUxSim = simulateDetection(uiUxDefects, 0.7, uiUxAgents);
  const uiUxMetrics = calculateDepartmentMetrics(uiUxSim.tp, uiUxSim.fp);
  departmentResults.push({
    departmentId: 'ui-ux',
    departmentName: 'UI/UX Testing',
    agentsDeployed: uiUxAgents,
    defectsFound: uiUxDefects,
    ...uiUxMetrics,
    evidence: uiUxSim.evidence
  });
  totalTP += uiUxSim.tp; totalFP += uiUxSim.fp;

  const a11yAgents = 100;
  const a11yDefects = metrics.imagesWithoutAlt + metrics.inputsWithoutLabels + metrics.headingHierarchyErrors;
  const a11ySim = simulateDetection(a11yDefects, 0.9, a11yAgents);
  const a11yMetrics = calculateDepartmentMetrics(a11ySim.tp, a11ySim.fp);
  departmentResults.push({
    departmentId: 'accessibility',
    departmentName: 'Accessibility Testing',
    agentsDeployed: a11yAgents,
    defectsFound: a11yDefects,
    ...a11yMetrics,
    evidence: a11ySim.evidence
  });
  totalTP += a11ySim.tp; totalFP += a11ySim.fp;

  const seoAgents = 100;
  const seoDefects = (metrics.hasMetaDescription ? 0 : 1) + (metrics.h1Count === 0 ? 1 : 0) + metrics.headingHierarchyErrors;
  const seoSim = simulateDetection(seoDefects, 0.8, seoAgents);
  const seoMetrics = calculateDepartmentMetrics(seoSim.tp, seoSim.fp);
  departmentResults.push({
    departmentId: 'seo',
    departmentName: 'Content & SEO Testing',
    agentsDeployed: seoAgents,
    defectsFound: seoDefects,
    ...seoMetrics,
    evidence: seoSim.evidence
  });
  totalTP += seoSim.tp; totalFP += seoSim.fp;

  const perfAgents = 100;
  const perfDefects = Math.floor(metrics.scriptTagCount / 10) + Math.floor(metrics.totalHtmlSizeKB / 100);
  const perfSim = simulateDetection(perfDefects, 0.6, perfAgents);
  const perfMetrics = calculateDepartmentMetrics(perfSim.tp, perfSim.fp);
  departmentResults.push({
    departmentId: 'performance',
    departmentName: 'Performance Testing',
    agentsDeployed: perfAgents,
    defectsFound: perfDefects,
    ...perfMetrics,
    evidence: perfSim.evidence
  });
  totalTP += perfSim.tp; totalFP += perfSim.fp;

  const journeyAgents = 100;
  const journeyDefects = Math.floor(metrics.formFieldCount / 5);
  const journeySim = simulateDetection(journeyDefects, 0.75, journeyAgents);
  const journeyMetrics = calculateDepartmentMetrics(journeySim.tp, journeySim.fp);
  departmentResults.push({
    departmentId: 'journey',
    departmentName: 'User Journey Testing',
    agentsDeployed: journeyAgents,
    defectsFound: journeyDefects,
    ...journeyMetrics,
    evidence: journeySim.evidence
  });
  totalTP += journeySim.tp; totalFP += journeySim.fp;

  const overallPrecision = calculatePrecision(totalTP, totalFP);
  const overallRecall = calculateRecall(totalTP, totalFN);
  const overallF1 = calculateF1(overallPrecision, overallRecall);
  
  const totalAgents = 500;
  const totalPasses = totalAgents - totalTP;
  const overallConfidence = calculateBayesianConfidence(totalPasses, totalTP);
  const nEff = calculateEffectiveSampleSize(totalAgents, 0.1);

  return {
    totalAgentsDeployed: totalAgents,
    totalDefectsFound: totalTP,
    overallPrecision,
    overallRecall,
    overallF1,
    overallConfidence,
    effectiveSampleSize: nEff,
    departmentResults
  };
}