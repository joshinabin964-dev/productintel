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

async function callGroq(messages: any[], maxTokens = 800) {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'openai/gpt-oss-120b', messages, temperature: 0.4, max_tokens: maxTokens })
    });
    const data = await res.json();
    return data.choices?.[0]?.message?.content || '';
  } catch (e) { return ''; }
}

function extractObject(text: string): any {
  const m = text.match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch (e) {} }
  return {};
}

// 🔥 GET: Fetch saved review analyses
export async function GET(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  
  const { data, error } = await supabaseAdmin
    .from('competitors')
    .select('url, name, review_analysis')
    .eq('user_id', userId)
    .not('review_analysis', 'is', null)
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

  // 🔥 Search for bad reviews
  const searchQuery = `${brandName} bad reviews complaints problems site:g2.com OR site:capterra.com OR site:trustpilot.com`;
  const reviewData = await jinaSearch(searchQuery);
  
  if (!reviewData) {
    return NextResponse.json({ error: 'Could not find reviews for this competitor.' }, { status: 400 });
  }

  // 🔥 AI Analysis
  const analysisPrompt = `You are a ruthless market analyst. Here are real user reviews and complaints about ${brandName}:

${reviewData.substring(0, 3000)}

Extract the key insights and output ONLY valid JSON:
{
  "what_users_hate": ["complaint 1", "complaint 2", "complaint 3"],
  "what_users_love": ["positive 1", "positive 2"],
  "opportunity": "One specific strategy to steal their customers by solving their biggest pain point"
}`;

  const raw = await callGroq([{ role: 'user', content: analysisPrompt }], 800);
  let analysis = extractObject(raw);
  
  if (!analysis.what_users_hate) {
    analysis = { 
      what_users_hate: ['Could not extract complaints'], 
      what_users_love: [], 
      opportunity: 'Analysis failed to parse.' 
    };
  }

  // 🔥 Save to database
  await supabaseAdmin
    .from('competitors')
    .update({ review_analysis: analysis })
    .eq('url', url)
    .eq('user_id', userId);

  return NextResponse.json({ success: true, analysis });
}