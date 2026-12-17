import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

async function callGroq(messages: any[]) {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'openai/gpt-oss-120b', messages, temperature: 0.3, max_tokens: 3000 })
    });
    const data = await res.json();
    return data.choices?.[0]?.message?.content || '';
  } catch (e) { return ''; }
}

function extractObject(text: string): any {
  if (!text) return null;
  const t = text.replace(/```json/gi, '').replace(/```/g, '');
  const f = t.indexOf('{'); const l = t.lastIndexOf('}');
  if (f !== -1 && l > f) {
    const s = t.slice(f, l + 1);
    try { return JSON.parse(s); } catch (e) {}
  }
  return null;
}

export async function GET(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  
  const { data } = await supabaseAdmin.from('growth_plans').select('plan_data, created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(1).single();
  if (data) return NextResponse.json(data.plan_data);
  return NextResponse.json(null);
}

export async function POST(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // 1. Fetch all existing intelligence for this user
  const { data: simData } = await supabaseAdmin.from('simulations').select('*').eq('user_id', userId).eq('status', 'completed').order('created_at', { ascending: false }).limit(1).single();
  const { data: spyData } = await supabaseAdmin.from('competitor_analyses').select('*').eq('user_id', userId).eq('status', 'completed').order('created_at', { ascending: false }).limit(1).single();
  const { data: reviewData } = await supabaseAdmin.from('competitor_analyses').select('*').eq('user_id', userId).not('review_analysis', 'is', null).order('created_at', { ascending: false }).limit(1).single();
  const { data: auditData } = await supabaseAdmin.from('website_audits').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(1).single();

  if (!simData && !spyData && !reviewData && !auditData) {
    return NextResponse.json({ error: 'No intelligence data found. Run a Simulator, Spy, Review, or Audit first.' }, { status: 400 });
  }

  // 2. Construct the evidence-based prompt
  const prompt = `You are a Senior Growth Strategist. Synthesize the following REAL intelligence data into a focused growth plan. 
  RULES: 
  1. Cite the source module for every opportunity (Simulator, Spy, Review, Audit).
  2. Do NOT invent metrics. If a module has no data, ignore it.
  3. Output ONLY valid JSON.

  DATA:
  - SIMULATOR: Validation Score: ${simData?.validation_score || 'N/A'}. Buy: ${simData?.buy_percentage}%. Hostile Segments: ${JSON.stringify(simData?.segment_results?.filter((s: any) => s.hostile).map((s: any) => s.tribe)) || 'None'}.
  - SPY: Kill Shot: ${spyData?.analysis?.kill_shot || 'N/A'}. Fatal Flaws: ${JSON.stringify(spyData?.analysis?.fatal_flaws) || 'None'}.
  - REVIEW: Users Hate: ${JSON.stringify(reviewData?.review_analysis?.what_users_hate) || 'N/A'}.
  - AUDIT: Total Score: ${auditData?.scores?.total || 'N/A'}. Top Findings: ${JSON.stringify(auditData?.audit_data?.findings?.slice(0, 5)) || 'None'}.

  JSON SCHEMA:
  {
    "health_score": <0-100 integer based on audit/sim scores>,
    "diagnosis": "<1 sentence brutal truth>",
    "opportunities": [
      { "title": "<actionable title>", "evidence": "<quote from data>", "source_module": "<Simulator|Spy|Review|Audit>", "impact": "<High|Medium|Low>", "effort": "<High|Medium|Low>" }
    ],
    "roadmap": {
      "week_1": { "focus": "<theme>", "actions": ["<task 1>", "<task 2>"] },
      "week_2": { "focus": "<theme>", "actions": ["<task 1>", "<task 2>"] },
      "week_3": { "focus": "<theme>", "actions": ["<task 1>", "<task 2>"] },
      "week_4": { "focus": "<theme>", "actions": ["<task 1>", "<task 2>"] }
    },
    "assets": {
      "meta_titles": ["<title 1>", "<title 2>", "<title 3>"],
      "meta_descriptions": ["<desc 1>", "<desc 2>", "<desc 3>"],
      "cta_rewrites": ["<cta 1>", "<cta 2>"],
      "blog_topics": ["<topic 1>", "<topic 2>", "<topic 3>"]
    }
  }`;

  const response = await callGroq([{ role: 'user', content: prompt }]);
  const plan = extractObject(response);

  if (!plan) return NextResponse.json({ error: 'AI generation failed.' }, { status: 500 });

  // 3. Save and return
  await supabaseAdmin.from('growth_plans').insert({ user_id: userId, plan_data: plan });
  return NextResponse.json(plan);
}