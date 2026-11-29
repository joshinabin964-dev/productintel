// --- REALISTIC BEHAVIORAL ENGINE ---

export interface Human {
  id: number;
  ageGroup: string;
  incomeLevel: 'Low' | 'Medium' | 'High';
  patience: number; 
  skepticism: number; 
  techLiteracy: number; 
}

export interface DemographicStat {
  group: string;
  converted: number;
  total: number;
  rate: number;
}

export interface SimulationResult {
  totalConverted: number;
  totalBounced: number;
  conversionRate: number;
  topFrictionReason: string;
  ageBreakdown: DemographicStat[];
  incomeBreakdown: DemographicStat[];
  detailedAudit: string[]; // New: Specific advice based on math
}

function mulberry32(a: number) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function boxMuller(rand: () => number, mean: number, stdDev: number): number {
  let u = 0, v = 0;
  while(u === 0) u = rand();
  while(v === 0) v = rand();
  const num = Math.sqrt( -2.0 * Math.log( u ) ) * Math.cos( 2.0 * Math.PI * v );
  return num * stdDev + mean;
}

export function generatePopulation(seedStr: string) {
  const rand = mulberry32(hashString(seedStr));
  const population: Human[] = [];
  const ageGroups = ['18-24', '25-34', '35-44', '45-54', '55+'];

  for (let i = 0; i < 1000; i++) {
    const ageRand = rand();
    const ageGroup = ageRand < 0.2 ? '18-24' : ageRand < 0.5 ? '25-34' : ageRand < 0.75 ? '35-44' : ageRand < 0.9 ? '45-54' : '55+';
    
    const incRand = rand();
    const incomeLevel = incRand < 0.3 ? 'Low' : incRand < 0.7 ? 'Medium' : 'High';

    let patience = Math.max(0, Math.min(100, Math.round(boxMuller(rand, 50, 20))));
    let skepticism = Math.max(0, Math.min(100, Math.round(boxMuller(rand, 50, 25))));
    let techLiteracy = Math.max(0, Math.min(100, Math.round(boxMuller(rand, 50, 20))));

    if (ageGroup === '18-24') { techLiteracy += 15; patience -= 10; }
    if (ageGroup === '55+') { techLiteracy -= 15; skepticism += 10; }
    if (incomeLevel === 'High') { skepticism += 10; }

    population.push({ id: i, ageGroup, incomeLevel, patience, skepticism, techLiteracy });
  }
  return population;
}

interface ProductMetrics {
  cognitiveLoad: number;
  frictionPoints: number;
  trustRisk: number;
  rewardClarity: number;
  findings: string[];
}

function simulateCollision(human: Human, product: ProductMetrics): { converted: boolean; reason: string } {
  // BASE CONVERSION RATE: Start at 50% (Realistic average for decent sites)
  let score = 50; 
  let reason = "General friction";

  // 1. COGNITIVE LOAD PENALTY (Max -30)
  // If load is 8/10, penalty is (8-5)*10 = 30.
  const loadPenalty = Math.max(0, (product.cognitiveLoad - 5) * 10);
  score -= loadPenalty;
  if (loadPenalty > 15) reason = "Cognitive Overload: Too many distractions";

  // 2. FRICTION PENALTY (Max -25)
  const frictionPenalty = Math.max(0, (product.frictionPoints - 4) * 8);
  score -= frictionPenalty;
  if (frictionPenalty > 10 && reason === "General friction") reason = "High Friction: Too many steps";

  // 3. TRUST RISK PENALTY (Max -40)
  // If risk is 8/10, penalty is (8-3)*8 = 40.
  const riskPenalty = Math.max(0, (product.trustRisk - 3) * 8);
  score -= riskPenalty;
  if (riskPenalty > 20) reason = "Trust Deficit: Design looks risky";

  // 4. REWARD CLARITY BONUS (Max +20)
  const clarityBonus = Math.max(0, (product.rewardClarity - 5) * 4);
  score += clarityBonus;

  // 5. HUMAN VARIANCE
  // Skeptical people need a higher score to convert.
  const threshold = 40 + (human.skepticism * 0.2);
  
  // Add some randomness (luck)
  const luck = (Math.random() * 20) - 10; 
  
  const finalScore = score + luck;
  const converted = finalScore > threshold;

  return { converted, reason };
}

export function runSimulation(seed: string, metrics: ProductMetrics): SimulationResult {
  const population = generatePopulation(seed);
  
  let totalConverted = 0;
  const ageStats: Record<string, { c: number; t: number }> = {};
  const incomeStats: Record<string, { c: number; t: number }> = {};
  const reasonCounts: Record<string, number> = {};

  population.forEach(h => {
    ageStats[h.ageGroup] = ageStats[h.ageGroup] || { c: 0, t: 0 };
    ageStats[h.ageGroup].t++;
    incomeStats[h.incomeLevel] = incomeStats[h.incomeLevel] || { c: 0, t: 0 };
    incomeStats[h.incomeLevel].t++;

    const { converted, reason } = simulateCollision(h, metrics);

    if (converted) {
      totalConverted++;
      ageStats[h.ageGroup].c++;
      incomeStats[h.incomeLevel].c++;
    } else {
      reasonCounts[reason] = (reasonCounts[reason] || 0) + 1;
    }
  });

  const formatStats = (stats: Record<string, { c: number; t: number }>): DemographicStat[] => 
    Object.entries(stats).map(([group, v]) => ({ group, converted: v.c, total: v.t, rate: Math.round((v.c / v.t) * 100) }));

  const topReason = Object.entries(reasonCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || "Product-Market fit is strong";

  // Generate Detailed Audit
  const detailedAudit: string[] = [];
  if (metrics.cognitiveLoad > 6) detailedAudit.push(`CRITICAL: Cognitive Load is ${metrics.cognitiveLoad}/10. Simplify the UI to reduce bounce rate.`);
  if (metrics.trustRisk > 6) detailedAudit.push(`WARNING: Trust Risk is high (${metrics.trustRisk}/10). Add testimonials or security badges.`);
  if (metrics.rewardClarity < 5) detailedAudit.push(`CRITICAL: Reward Clarity is low (${metrics.rewardClarity}/10). Make the main benefit obvious immediately.`);
  if (metrics.findings.length > 0) detailedAudit.push(...metrics.findings);

  return {
    totalConverted,
    totalBounced: 1000 - totalConverted,
    conversionRate: Math.round((totalConverted / 1000) * 100),
    topFrictionReason: topReason,
    ageBreakdown: formatStats(ageStats),
    incomeBreakdown: formatStats(incomeStats),
    detailedAudit
  };
}