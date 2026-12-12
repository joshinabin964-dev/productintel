import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

async function jinaSearch(query: string) {
  try {
    const res = await fetch(`https://s.jina.ai/${encodeURIComponent(query)}`, { headers: { 'Accept': 'application/json' } });
    if (!res.ok) return '';
    const data = await res.json();
    return data.data?.content || '';
  } catch (e) { return ''; }
}

async function callGroq(messages: any[], maxTokens = 2048) {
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

// 🔥 FIXED GET: return ALL rivals so the user can click Analyze (no more null-filter)
export async function GET(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data, error } = await supabaseAdmin
    .from('competitors')
    .select('url, name, review_analysis, status')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data || []);
}

// 🔥 POST: Analyze reviews for a specific competitor
export async function POST(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { url, name } = await request.json();
  if (!url) return NextResponse.json({ error: 'No URL provided' }, { status: 400 });

  const brandName = name || url.replace(/^https?:\/\//, '').split('/')[0];

  const searchQuery = `${brandName} bad reviews complaints problems site:g2.com OR site:capterra.com OR site:trustpilot.com`;
  const reviewData = await jinaSearch(searchQuery);

  if (!reviewData) {
    return NextResponse.json({ error: 'Could not find reviews for this competitor. Try a different rival.' }, { status: 400 });
  }

  const analysisPrompt = `You are a ruthless market analyst. Here are real user reviews and complaints about ${brandName}:

${reviewData.substring(0, 3000)}

Extract the key insights and output ONLY valid JSON:
{
  "what_users_hate": ["complaint 1", "complaint 2", "complaint 3"],
  "what_users_love": ["positive 1", "positive 2"],
  "opportunity": "One specific strategy to steal their customers by solving their biggest pain point"
}`;

  const raw = await callGroq([{ role: 'user', content: analysisPrompt }], 2048);
  if (raw.startsWith('__ERR__')) return NextResponse.json({ error: 'AI provider returned nothing. Check Groq key/rate limit.' }, { status: 502 });

  let analysis = extractObject(raw);
  if (!analysis || !analysis.what_users_hate) {
    analysis = {
      what_users_hate: ['Could not extract complaints'],
      what_users_love: [],
      opportunity: 'Analysis failed to parse — the search returned no readable reviews.'
    };
  }

  await supabaseAdmin
    .from('competitors')
    .update({ review_analysis: analysis })
    .eq('url', url)
    .eq('user_id', userId);

  return NextResponse.json({ success: true, analysis });
}