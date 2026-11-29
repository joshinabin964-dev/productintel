export interface Persona {
  id: number;
  type: string;
  patience: number; // 0-100 (How much text/scrolling they tolerate)
  skepticism: number; // 0-100 (How much they need proof/logos)
  visualFocus: number; // 0-100 (Do they look at images or read text?)
  priceSensitivity: number; // 0-100 (How quickly they look for pricing)
}

export interface SimulationResult {
  totalConverted: number;
  totalBounced: number;
  conversionRate: number;
  topFrictionPoint: string;
  personaBreakdown: { type: string; converted: number }[];
}

// 1. Generate 100 Unique Brains
export function generatePersonas(): Persona[] {
  const personas: Persona[] = [];
  const types = ["Impulsive Scroller", "Skeptical Researcher", "Visual Learner", "Price Shopper", "Tech Expert"];

  for (let i = 1; i <= 100; i++) {
    personas.push({
      id: i,
      type: types[Math.floor(Math.random() * types.length)],
      patience: Math.floor(Math.random() * 100),
      skepticism: Math.floor(Math.random() * 100),
      visualFocus: Math.floor(Math.random() * 100),
      priceSensitivity: Math.floor(Math.random() * 100),
    });
  }
  return personas;
}

// 2. Run the Mathematical Simulation
export function runSimulation(personas: Persona[], goal: string, audience: string): SimulationResult {
  let converted = 0;
  let bounced = 0;
  const frictionPoints: string[] = [];
  const breakdown: Record<string, number> = {};

  personas.forEach(p => {
    let score = 50; // Base conversion probability

    // Math Logic 1: Goal Complexity (Hick's Law)
    const goalWords = goal.split(' ').length;
    if (goalWords > 6) score -= (p.patience * 0.3); // Complex goals lose impatient people

    // Math Logic 2: Audience Specificity (Niche Math)
    const audienceWords = audience.split(' ').length;
    if (audienceWords < 3) score -= (p.skepticism * 0.4); // Broad audiences trigger skeptics

    // Math Logic 3: Persona-Specific Penalties
    if (p.type === "Price Shopper" && !goal.toLowerCase().includes("free") && !goal.toLowerCase().includes("price")) {
      score -= p.priceSensitivity * 0.5;
      if (!frictionPoints.includes("Missing pricing clarity")) frictionPoints.push("Missing pricing clarity");
    }
    
    if (p.type === "Skeptical Researcher" && p.skepticism > 80) {
      score -= 20; // High skeptics need social proof (we will add this later)
      if (!frictionPoints.includes("Lack of social proof")) frictionPoints.push("Lack of social proof");
    }

    // Determine if they convert (Threshold is 60)
    if (score >= 60) {
      converted++;
    } else {
      bounced++;
    }

    // Track breakdown by type
    breakdown[p.type] = (breakdown[p.type] || 0) + (score >= 60 ? 1 : 0);
  });

  return {
    totalConverted: converted,
    totalBounced: bounced,
    conversionRate: converted, // Since it's out of 100, converted = percentage
    topFrictionPoint: frictionPoints.length > 0 ? frictionPoints[0] : "Flow is too complex for the target audience",
    personaBreakdown: Object.entries(breakdown).map(([type, count]) => ({ type, converted: count })),
  };
}