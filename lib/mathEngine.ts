// --- REAL MATHEMATICAL ENGINE ---
// Based on the 1,000-Agent Technical Specification

export interface BayesianResult {
  alpha: number;
  beta: number;
  mean: number; // E[p]
  lowerBound: number; // 95% CI Lower
  upperBound: number; // 95% CI Upper
}

// 1. Effective Sample Size (Accounts for correlation between agents)
// N_eff = N / (1 + (N - 1)ρ)
export function calculateEffectiveSampleSize(N: number, rho: number): number {
  if (rho >= 1) return 1;
  return N / (1 + (N - 1) * rho);
}

// 2. Precision & Recall
export function calculatePrecision(tp: number, fp: number): number {
  const denominator = tp + fp;
  return denominator === 0 ? 0 : tp / denominator;
}

export function calculateRecall(tp: number, fn: number): number {
  const denominator = tp + fn;
  return denominator === 0 ? 0 : tp / denominator;
}

// 3. F1 Score (Harmonic Mean)
export function calculateF1(precision: number, recall: number): number {
  const denominator = precision + recall;
  return denominator === 0 ? 0 : (2 * precision * recall) / denominator;
}

// 4. Bayesian Confidence (Beta Distribution)
// p ~ Beta(α, β) where α = 1 + Passes, β = 1 + Failures
// E[p] = α / (α + β)
export function calculateBayesianConfidence(passes: number, failures: number): BayesianResult {
  const alpha = 1 + passes;
  const beta = 1 + failures;
  const mean = alpha / (alpha + beta);
  
  // Approximation of 95% Confidence Interval using Normal approximation to Beta
  // Variance = (α * β) / ((α + β)^2 * (α + β + 1))
  const variance = (alpha * beta) / (Math.pow(alpha + beta, 2) * (alpha + beta + 1));
  const stdDev = Math.sqrt(variance);
  
  // 95% CI is roughly mean ± 1.96 * stdDev
  const lowerBound = Math.max(0, mean - 1.96 * stdDev);
  const upperBound = Math.min(1, mean + 1.96 * stdDev);

  return { alpha, beta, mean, lowerBound, upperBound };
}

// 5. Mutation Score
export function calculateMutationScore(detected: number, total: number): number {
  return total === 0 ? 0 : detected / total;
}

// 6. Execution Rate
export function calculateExecutionRate(successful: number, total: number): number {
  return total === 0 ? 0 : successful / total;
}