// --- DEEP VISUAL ANALYZER ---

export interface VisualMetrics {
  cognitiveLoad: number; // 1-10
  frictionPoints: number; // 1-10
  trustRisk: number; // 1-10
  rewardClarity: number; // 1-10
  whitespaceScore: number; // 1-10 (10 is good)
  contrastScore: number; // 1-10 (10 is good)
  details: string;
  findings: string[]; // List of specific issues found
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export async function analyzeImages(images: string[]): Promise<VisualMetrics> {
  if (images.length === 0) {
    return { cognitiveLoad: 5, frictionPoints: 5, trustRisk: 5, rewardClarity: 5, whitespaceScore: 5, contrastScore: 5, details: "No images.", findings: [] };
  }

  const img = await loadImage(images[0]);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { cognitiveLoad: 5, frictionPoints: 5, trustRisk: 5, rewardClarity: 5, whitespaceScore: 5, contrastScore: 5, details: "Error.", findings: [] };

  const scale = Math.min(1, 800 / img.width);
  canvas.width = img.width * scale;
  canvas.height = img.height * scale;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imageData.data;
  const totalPixels = canvas.width * canvas.height;

  // 1. COGNITIVE LOAD (Color Clutter)
  const colorMap = new Set<string>();
  let edgeTransitions = 0;
  let lastColor = '';
  for (let i = 0; i < data.length; i += 80) {
    const r = Math.floor(data[i] / 32) * 32;
    const g = Math.floor(data[i+1] / 32) * 32;
    const b = Math.floor(data[i+2] / 32) * 32;
    const colorKey = `${r},${g},${b}`;
    colorMap.add(colorKey);
    if (lastColor && lastColor !== colorKey) edgeTransitions++;
    lastColor = colorKey;
  }
  const uniqueColors = colorMap.size;
  const cognitiveLoad = Math.min(10, Math.max(1, Math.round((uniqueColors / 20) + (edgeTransitions / 800))));

  // 2. WHITESPACE & PROFESSIONALISM (Trust)
  let whitespacePixels = 0;
  for (let i = 0; i < data.length; i += 16) {
    const r = data[i], g = data[i+1], b = data[i+2];
    if ((r > 220 && g > 220 && b > 220) || (r < 40 && g < 40 && b < 40)) {
      whitespacePixels++;
    }
  }
  const whitespaceRatio = whitespacePixels / (totalPixels / 4);
  const whitespaceScore = Math.min(10, Math.max(1, Math.round(whitespaceRatio * 15))); // Higher is better
  const trustRisk = Math.max(1, Math.min(10, 11 - whitespaceScore)); // Invert for risk

  // 3. CONTRAST & CLARITY (Reward)
  let brightnessSum = 0;
  let pixelCount = 0;
  for (let i = 0; i < data.length; i += 16) {
    brightnessSum += (data[i] + data[i+1] + data[i+2]) / 3;
    pixelCount++;
  }
  const avgBrightness = brightnessSum / pixelCount;
  
  // Calculate variance for contrast
  let varianceSum = 0;
  for (let i = 0; i < data.length; i += 16) {
    const b = (data[i] + data[i+1] + data[i+2]) / 3;
    varianceSum += Math.pow(b - avgBrightness, 2);
  }
  const stdDev = Math.sqrt(varianceSum / pixelCount);
  const contrastScore = Math.min(10, Math.max(1, Math.round(stdDev / 20)));
  const rewardClarity = contrastScore; // High contrast usually means clear CTAs

  // 4. FRICTION (Element Density)
  const frictionPoints = Math.min(10, Math.max(1, Math.round(edgeTransitions / 600)));

  // --- GENERATE FINDINGS ---
  const findings: string[] = [];
  if (cognitiveLoad > 7) findings.push("High cognitive load detected. Too many colors or elements competing for attention.");
  if (whitespaceScore < 4) findings.push("Low whitespace. The design feels cluttered and unprofessional, reducing trust.");
  if (contrastScore < 4) findings.push("Low contrast. Text and buttons may be hard to distinguish from the background.");
  if (frictionPoints > 6) findings.push("High element density. Users may feel overwhelmed by the number of interactive options.");
  if (findings.length === 0) findings.push("Visual metrics are within acceptable ranges.");

  const details = `Analyzed ${uniqueColors} color clusters. Whitespace: ${(whitespaceRatio*100).toFixed(0)}%. Contrast StdDev: ${stdDev.toFixed(0)}.`;

  return {
    cognitiveLoad,
    frictionPoints,
    trustRisk,
    rewardClarity,
    whitespaceScore,
    contrastScore,
    details,
    findings
  };
}