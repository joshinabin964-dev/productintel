import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

const ENGINE_VERSION = 'v4-oss';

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

// 🔥 FIXED MODELS: gpt-oss-20b (primary) + gpt-oss-120b (fallback). Llama retired on free tier.
async function callGroq(prompt: string): Promise<{ action: string; before: string; after: string } | null> {
  const models = ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'];
  for (const model of models) {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.2,
          max_tokens: 500,
        }),
      });
      const data = await res.json();
      if (data.error) { console.error('Groq error', model, data.error); continue; }
      const content = data?.choices?.[0]?.message?.content;
      if (!content) continue;

      const a = content.match(/ACTION:\s*(.+?)(?=\n\s*BEFORE:|\n\s*AFTER:|$)/is);
      const b = content.match(/BEFORE:\s*(.+?)(?=\n\s*ACTION:|\n\s*AFTER:|$)/is);
      const c = content.match(/AFTER:\s*(.+?)(?=\n\s*ACTION:|\n\s*BEFORE:|$)/is);
      const action = a?.[1]?.trim();
      const before = b?.[1]?.trim();
      const after = c?.[1]?.trim();

      if (action || before || after) {
        return {
          action: action || 'Improve this area based on the evidence.',
          before: before || 'Current state (see evidence)',
          after: after || action || 'Apply the strategy above.',
        };
      }
      return { action: content.trim(), before: 'Current state (see evidence)', after: content.trim() };
    } catch (e) {
      console.error('Groq fetch error', model, e);
      continue;
    }
  }
  return null;
}

export async function GET(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { data } = await supabaseAdmin.from('growth_plans').select('plan_data').eq('user_id', userId).order('created_at', { ascending: false }).limit(1).single();
  return NextResponse.json(data?.plan_data || null);
}

export async function POST(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: audit } = await supabaseAdmin.from('website_audits').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(1).single();
  const { data: sim } = await supabaseAdmin.from('simulations').select('*').eq('user_id', userId).eq('status', 'completed').order('created_at', { ascending: false }).limit(1).single();
  const { data: spy } = await supabaseAdmin.from('competitor_analyses').select('*').eq('user_id', userId).eq('status', 'completed').order('created_at', { ascending: false }).limit(1).single();
  const { data: review } = await supabaseAdmin.from('competitor_analyses').select('*').eq('user_id', userId).not('review_analysis', 'is', null).order('created_at', { ascending: false }).limit(1).single();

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

  const themeScores: Record<string, { sources: Set<string>; quotes: string[]; maxSeverity: number }> = {};
  findings.forEach(f => {
    if (!themeScores[f.theme]) themeScores[f.theme] = { sources: new Set(), quotes: [], maxSeverity: 0 };
    themeScores[f.theme].sources.add(f.source);
    themeScores[f.theme].quotes.push(f.quote);
    if (f.severity > themeScores[f.theme].maxSeverity) themeScores[f.theme].maxSeverity = f.severity;
  });

  const rankedThemes = Object.entries(themeScores)
    .filter(([theme]) => theme !== 'General')
    .map(([theme, data]) => ({ theme, score: data.sources.size * 10 + data.maxSeverity, sources: Array.from(data.sources), quotes: data.quotes }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  if (rankedThemes.length === 0) {
    return NextResponse.json({ error: 'No findings yet. Run an Audit, Simulator, Spy, or Review first.' }, { status: 400 });
  }

  const finalFixes = [];
  for (const item of rankedThemes) {
    const competitorBenchmark = item.sources.includes('Spy')
      ? "Use the competitor's winning strategy from the evidence as the benchmark."
      : "Focus on industry best practices.";

    const prompt = `You are an elite conversion expert.
Problem Theme: "${item.theme}"
Evidence: ${item.quotes.slice(0, 3).join(' | ')}
Sources: ${item.sources.join(', ')}

Rules:
1. ACCURACY: Do NOT invent stats. Use only the evidence.
2. BENCHMARK: ${competitorBenchmark}
3. Fill BEFORE and AFTER with SHORT concrete phrases (never empty). BEFORE = the current bad state implied by the evidence. AFTER = the exact replacement text/label to paste.
4. Output EXACTLY in this format, no other text:

ACTION: [one sentence strategy]
BEFORE: [short phrase of current bad state]
AFTER: [the exact new text/label to use]`;

    const ai = await callGroq(prompt);

    finalFixes.push({
      theme: item.theme,
      title: `Fix your ${item.theme.toLowerCase()}`,
      sources: item.sources,
      confidence: item.sources.length,
      evidence: item.quotes.slice(0, 3),
      action: ai?.action || `Improve ${item.theme} using the evidence above.`,
      before: ai?.before || item.quotes[0] || 'Current state (see evidence)',
      after: ai?.after || ai?.action || `Apply the strategy above for ${item.theme}.`,
    });
  }

  const plan = { engine_version: ENGINE_VERSION, fixes: finalFixes, generated_at: new Date().toISOString() };
  
  // 🔥 FIX: upsert was silently failing (no unique constraint on user_id) → stale row on reload.
  // delete+insert guarantees the DB always holds the latest plan.
  await supabaseAdmin.from('growth_plans').delete().eq('user_id', userId);
  const { error: saveErr } = await supabaseAdmin.from('growth_plans').insert({ user_id: userId, plan_data: plan });
  if (saveErr) console.error('growth_plans save failed:', saveErr.message);

  return NextResponse.json(plan);
}