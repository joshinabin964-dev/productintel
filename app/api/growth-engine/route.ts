import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

async function callGroq(messages: any[], maxTokens = 3000) {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'openai/gpt-oss-120b', messages, temperature: 0.4, max_tokens: maxTokens })
    });
    const data = await res.json();
    if (data.error) return `__ERR__${data.error.message}`;
    return data.choices?.[0]?.message?.content || '';
  } catch (e) { return `__ERR__network`; }
}

function extractObject(text: string): any {
  if (!text) return null;
  const t = text.replace(/```json/gi, '').replace(/```/g, '');
  const first = t.indexOf('{');
  const last = t.lastIndexOf('}');
  if (first !== -1 && last > first) {
    const slice = t.slice(first, last + 1);
    try { return JSON.parse(slice); } catch (e) {}
    try { return JSON.parse(slice.replace(/,\s*([}\]])/g, '$1')); } catch (e) {}
  }
  return null;
}

export async function GET(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  
  const { data, error } = await supabaseAdmin
    .from('growth_strategies')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .single();
    
  if (error && error.code !== 'PGRST116') return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data || null);
}

export async function POST(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // 1. Gather all existing intelligence
  const { data: onboarding } = await supabaseAdmin.from('onboarding').select('*').eq('user_id', userId).single();
  const { data: competitors } = await supabaseAdmin.from('competitors').select('*').eq('user_id', userId);
  const { data: simulations } = await supabaseAdmin.from('simulations').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(1);
  
  const latestSim = simulations?.[0];
  const rivals = competitors || [];

  // 2. Build the Master Orchestrator Prompt
  const context = `
    USER PRODUCT: ${onboarding?.product_url || 'Unknown'} | ${onboarding?.objectives || 'No objectives set'}
    
    COMPETITOR INTELLIGENCE:
    ${rivals.map(r => `- ${r.name || r.url}: Flaws: ${JSON.stringify(r.analysis?.fatal_flaws || [])} | Reviews Hate: ${JSON.stringify(r.review_analysis?.what_users_hate || [])}`).join('\n')}
    
    SIMULATOR DATA (1000 AI Customers):
    Validation Score: ${latestSim?.validation_score || 'N/A'}
    Buy/Pass/Maybe: ${latestSim?.buy_percentage || 0}% / ${latestSim?.pass_percentage || 0}% / ${latestSim?.maybe_percentage || 0}%
    Top Churn Triggers: ${JSON.stringify(latestSim?.segment_results?.slice(0, 3).map(s => s.churn_trigger) || [])}
    Price Sensitivity: ${latestSim?.segment_results?.reduce((sum, s) => sum + (s.price_sensitivity || 5), 0) / 10 || 'N/A'}/10
  `;

  const prompt = `You are the Chief Growth Officer. Analyze the following business intelligence and generate a strict JSON growth strategy.
  
  CONTEXT:
  ${context}

  RULES:
  1. NEVER invent data. If data is missing, state "Requires more data collection".
  2. Cite specific evidence in every recommendation (e.g., "Because Simulator Tribe 8 had Trust Deficit 8/10...").
  3. Calculate Opportunity Score (OS) as: (Impact * Confidence) / (Effort * Cost). Use 1-10 scales.
  
  OUTPUT ONLY VALID JSON (no markdown):
  {
    "growth_health_score": <number 0-100>,
    "top_opportunities": [
      { "title": "...", "impact": <1-10>, "confidence": <1-10>, "effort": <1-10>, "cost": <1-10>, "os_score": <calculated>, "evidence": "..." }
    ],
    "roadmap_30_days": {
      "week_1": { "focus": "...", "actions": ["...", "..."] },
      "week_2": { "focus": "...", "actions": ["...", "..."] },
      "week_3": { "focus": "...", "actions": ["...", "..."] },
      "week_4": { "focus": "...", "actions": ["...", "..."] }
    },
    "experiments": [
      { "hypothesis": "...", "metric": "...", "baseline": "...", "target": "...", "audience": "..." }
    ]
  }`;

  const raw = await callGroq([{ role: 'user', content: prompt }], 3000);
  if (raw.startsWith('__ERR__')) return NextResponse.json({ error: 'AI provider failed.' }, { status: 502 });

  const strategy = extractObject(raw);
  if (!strategy || !strategy.growth_health_score) {
    return NextResponse.json({ error: 'Failed to generate valid strategy structure.' }, { status: 500 });
  }

  // 3. Save to DB
  const { data: saved, error } = await supabaseAdmin
    .from('growth_strategies')
    .insert({
      user_id: userId,
      health_score: strategy.growth_health_score,
      opportunities: strategy.top_opportunities,
      roadmap: strategy.roadmap_30_days,
      experiments: strategy.experiments
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(saved);
}