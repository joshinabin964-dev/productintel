import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

export async function POST(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // 1. Fetch all intelligence
  const { data: audit } = await supabaseAdmin.from('website_audits').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(1).single();
  const { data: sim } = await supabaseAdmin.from('simulations').select('*').eq('user_id', userId).eq('status', 'completed').order('created_at', { ascending: false }).limit(1).single();
  const { data: spy } = await supabaseAdmin.from('competitor_analyses').select('*').eq('user_id', userId).eq('status', 'completed').order('created_at', { ascending: false }).limit(1).single();
  const { data: review } = await supabaseAdmin.from('competitor_analyses').select('*').eq('user_id', userId).not('review_analysis', 'is', null).order('created_at', { ascending: false }).limit(1).single();

  // 2. Build the context for the AI
  const context = `
    AUDIT FINDINGS: ${JSON.stringify(audit?.audit_data?.findings || [])}
    SIMULATOR HOSTILE SEGMENTS: ${JSON.stringify(sim?.segment_results?.filter((s: any) => s.hostile) || [])}
    SPY FATAL FLAWS: ${JSON.stringify(spy?.analysis?.fatal_flaws || [])}
    REVIEW COMPLAINTS: ${JSON.stringify(review?.review_analysis?.what_users_hate || [])}
  `;

  // 3. Call Groq (using the working model)
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'openai/gpt-oss-120b',
        messages: [{
          role: 'system',
          content: 'You are an elite business consultant. You write clear, evidence-based briefs. You NEVER invent facts. You ONLY use the provided data.'
        }, {
          role: 'user',
          content: `Based on the following data, write a Consultant Brief.
          
          DATA:
          ${context}

          OUTPUT FORMAT (JSON ONLY):
          {
            "story": "A 2-3 paragraph executive summary. Paragraph 1: The current state and the biggest problem. Paragraph 2: Why this problem exists (root cause from data). Paragraph 3: The opportunity if fixed.",
            "plan": [
              { "week": "Week 1", "focus": "The main theme for this week", "actions": ["Action 1", "Action 2"] },
              { "week": "Week 2", "focus": "...", "actions": ["..."] },
              { "week": "Week 3", "focus": "...", "actions": ["..."] },
              { "week": "Week 4", "focus": "...", "actions": ["..."] }
            ],
            "proof": ["Key data point 1", "Key data point 2", "Key data point 3"]
          }`
        }],
        temperature: 0.3,
        max_tokens: 1500,
        response_format: { type: 'json_object' }
      })
    });

    const data = await res.json();
    if (data.error) {
      console.error('Groq Error:', data.error);
      return NextResponse.json({ error: 'AI generation failed' }, { status: 500 });
    }

    const content = data.choices?.[0]?.message?.content;
    const brief = JSON.parse(content.replace(/```json/g, '').replace(/```/g, '').trim());

    // 4. Save to DB
    await supabaseAdmin.from('consultant_briefs').upsert({ user_id: userId, brief_data: brief }, { onConflict: 'user_id' });

    return NextResponse.json(brief);
  } catch (e) {
    console.error('Brief generation error:', e);
    return NextResponse.json({ error: 'Failed to generate brief' }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data } = await supabaseAdmin.from('consultant_briefs').select('brief_data').eq('user_id', userId).order('created_at', { ascending: false }).limit(1).single();
  return NextResponse.json(data?.brief_data || null);
}