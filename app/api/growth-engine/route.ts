import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer'; // Adjust path if your admin client is elsewhere

// 🔥 THEME MAPPER: Maps raw findings to standard themes for correlation
const THEME_KEYWORDS: Record<string, string[]> = {
  'CTA': ['button', 'cta', 'call to action', 'click', 'link', 'action', 'subscribe'],
  'Trust': ['trust', 'badge', 'testimonial', 'review', 'security', 'certification', 'logo', 'guarantee'],
  'Speed': ['speed', 'load', 'performance', 'lcp', 'slow', 'optimize', 'image size', 'render'],
  'Pricing': ['price', 'cost', 'expensive', 'plan', 'subscription', 'fee', 'billing'],
  'Mobile': ['mobile', 'responsive', 'phone', 'tablet', 'viewport', 'tap target'],
  'Checkout': ['checkout', 'cart', 'payment', 'buy', 'purchase', 'form', 'shipping'],
  'SEO': ['seo', 'meta', 'title', 'description', 'h1', 'heading', 'keyword', 'alt text'],
  'Content': ['content', 'copy', 'text', 'read', 'blog', 'article', 'typo']
};

function findTheme(text: string): string {
  if (!text) return 'General';
  const lower = text.toLowerCase();
  for (const [theme, keywords] of Object.entries(THEME_KEYWORDS)) {
    if (keywords.some(k => lower.includes(k))) return theme;
  }
  return 'General';
}

async function callGroq(prompt: string) {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.1, // Strict accuracy
        response_format: { type: "json_object" } // Forces JSON
      })
    });
    const data = await res.json();
    const rawContent = data.choices?.[0]?.message?.content || '{}';

    // Safety net: strip markdown backticks if the AI adds them
    const cleanContent = rawContent.replace(/```json/g, '').replace(/```/g, '').trim();
    return JSON.parse(cleanContent);
  } catch (e) {
    console.error('Groq JSON parse error:', e);
    return null;
  }
}

export async function GET(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data } = await supabaseAdmin
    .from('growth_plans')
    .select('plan_data')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .single();
  return NextResponse.json(data?.plan_data || null);
}

export async function POST(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // 1. Fetch all intelligence
  const { data: audit } = await supabaseAdmin.from('website_audits').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(1).single();
  const { data: sim } = await supabaseAdmin.from('simulations').select('*').eq('user_id', userId).eq('status', 'completed').order('created_at', { ascending: false }).limit(1).single();
  const { data: spy } = await supabaseAdmin.from('competitor_analyses').select('*').eq('user_id', userId).eq('status', 'completed').order('created_at', { ascending: false }).limit(1).single();
  const { data: review } = await supabaseAdmin.from('competitor_analyses').select('*').eq('user_id', userId).not('review_analysis', 'is', null).order('created_at', { ascending: false }).limit(1).single();

  // 2. Extract findings and map to themes
  const findings: { theme: string; source: string; quote: string; severity: number }[] = [];

  if (audit?.audit_data?.findings) {
    audit.audit_data.findings.forEach((f: any) => {
      findings.push({ theme: findTheme(f.category + ' ' + f.finding), source: 'Audit', quote: f.finding, severity: f.risk === 'Critical' ? 3 : f.risk === 'High' ? 2 : 1 });
    });
  }

  if (sim?.segment_results) {
    sim.segment_results.filter((s: any) => s.hostile).forEach((s: any) => {
      findings.push({ theme: findTheme(s.objection), source: 'Simulator', quote: `${s.tribe}: ${s.objection}`, severity: 3 });
    });
  }

  if (spy?.analysis?.fatal_flaws) {
    spy.analysis.fatal_flaws.forEach((f: string) => {
      findings.push({ theme: findTheme(f), source: 'Spy', quote: f, severity: 2 });
    });
  }

  if (review?.review_analysis?.what_users_hate) {
    review.review_analysis.what_users_hate.forEach((h: any) => {
      const text = typeof h === 'string' ? h : h.text;
      findings.push({ theme: findTheme(text), source: 'Reviews', quote: text, severity: 2 });
    });
  }

  // 3. Correlate: Count sources per theme
  const themeScores: Record<string, { sources: Set<string>; quotes: string[]; maxSeverity: number }> = {};
  findings.forEach(f => {
    if (!themeScores[f.theme]) themeScores[f.theme] = { sources: new Set(), quotes: [], maxSeverity: 0 };
    themeScores[f.theme].sources.add(f.source);
    themeScores[f.theme].quotes.push(f.quote);
    if (f.severity > themeScores[f.theme].maxSeverity) themeScores[f.theme].maxSeverity = f.severity;
  });

  // FIX #2: drop the "General" bucket so we never render "Fix your general"
  const rankedThemes = Object.entries(themeScores)
    .filter(([theme]) => theme !== 'General')
    .map(([theme, data]) => ({
      theme,
      score: data.sources.size * 10 + data.maxSeverity,
      sources: Array.from(data.sources),
      quotes: data.quotes,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3); // Top 3

  // 4. Generate Actions for Top 3 (Strict JSON Mode)
  const finalFixes = [];
  for (const item of rankedThemes) {
    const competitorBenchmark = item.sources.includes('Spy')
      ? "Use the competitor's winning strategy from the evidence as the benchmark."
      : "Focus on industry best practices.";

    // FIX #1: force the model to DERIVE short before/after phrases (never empty)
    const prompt = `You are an elite conversion expert.
Problem Theme: "${item.theme}"
Evidence: ${item.quotes.slice(0, 3).join('; ')}
Sources: ${item.sources.join(', ')}

Rules:
1. ACCURACY: Do NOT invent stats. Use only the evidence.
2. BENCHMARK: ${competitorBenchmark}
3. You MUST fill "before" and "after" with SHORT phrases (never empty). "before" = the current bad state implied by the evidence. "after" = the exact replacement text/label to paste.
4. Output ONLY valid JSON.

JSON:
{
  "action": "1 sentence strategy",
  "before": "short phrase of current bad state",
  "after": "the exact new text/label to use"
}`;

    const aiResponse = await callGroq(prompt);

    // FIX #3: useful fallbacks so a box is NEVER blank
    finalFixes.push({
      theme: item.theme,
      title: `Fix your ${item.theme.toLowerCase()}`,
      sources: item.sources,
      evidence: item.quotes.slice(0, 3),
      action: aiResponse?.action || `Improve ${item.theme} based on the evidence above.`,
      before: aiResponse?.before || item.quotes[0] || 'Current state (see evidence above)',
      after: aiResponse?.after || aiResponse?.action || 'Apply the strategy below',
    });
  }

  const plan = { fixes: finalFixes, generated_at: new Date().toISOString() };
  await supabaseAdmin.from('growth_plans').upsert({ user_id: userId, plan_data: plan }, { onConflict: 'user_id' });

  return NextResponse.json(plan);
}