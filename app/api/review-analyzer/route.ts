import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

// 🔥 FIXED: Jina Search returns an ARRAY; also tolerate object format
async function jinaSearch(query: string) {
  try {
    const res = await fetch(`https://s.jina.ai/${encodeURIComponent(query)}`, {
      headers: { 'Accept': 'application/json', 'X-Timeout': '12' }
    });
    if (!res.ok) return '';
    const data = await res.json();
    const arr = Array.isArray(data?.data)
      ? data.data
      : (data?.data?.content ? [data.data] : []);
    const text = arr
      .map((d: any) => `${d.title || ''}\n${d.content || d.description || ''}`.trim())
      .filter(Boolean)
      .join('\n\n---\n\n');
    return text.substring(0, 4000);
  } catch (e) {
    console.error('jinaSearch error:', e);
    return '';
  }
}

// 🔥 Reliable Reader (this is what made the Spy work)
async function scrapeUrl(url: string) {
  try {
    const cleanUrl = url.startsWith('http') ? url : `https://${url}`;
    const res = await fetch(`https://r.jina.ai/${cleanUrl}`, {
      headers: { 'Accept': 'text/plain', 'X-Timeout': '10' }
    });
    if (!res.ok) return null;
    const text = await res.text();
    return (text && text.length > 50) ? text.substring(0, 2500) : null;
  } catch (e) { return null; }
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

// 🔥 GET: return ALL rivals so the user can click Analyze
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

// 🔥 POST: Analyze reviews for a specific competitor (live search + honest fallback)
export async function POST(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { url, name } = await request.json();
  if (!url) return NextResponse.json({ error: 'No URL provided' }, { status: 400 });

  const brandName = name || url.replace(/^https?:\/\//, '').split('/')[0];

  // 1) Try live review search (multiple natural queries, merged)
  const queries = [
    `${brandName} negative reviews complaints problems`,
    `${brandName} user complaints reddit trustpilot g2`
  ];
  let reviewData = '';
  for (const q of queries) {
    const r = await jinaSearch(q);
    if (r && r.length > 80) { reviewData += (reviewData ? '\n\n===\n\n' : '') + r; if (reviewData.length > 3500) break; }
  }

  let source = 'live';
  let contextBlock = reviewData;

  // 2) Fallback: scrape the rival's own site (reliable) + model knowledge of public sentiment
  if (!contextBlock || contextBlock.length < 120) {
    const site = await scrapeUrl(url);
    if (!site) {
      return NextResponse.json({ error: 'Could not find reviews and could not read the competitor site. Try a different rival.' }, { status: 400 });
    }
    source = 'synthesis';
    contextBlock = `SCRAPED COMPETITOR SITE (${url}):\n${site}\n\n(No live review feed was available; use your knowledge of ${brandName}'s public reputation plus the site above.)`;
  }

  const analysisPrompt = `You are a ruthless market analyst studying ${brandName}.
${source === 'live'
  ? 'Below are REAL user reviews/complaints pulled from the web:'
  : 'Below is the competitor site content plus your knowledge of their public reputation:'}

${contextBlock.substring(0, 3500)}

Output ONLY valid JSON (no prose):
{
  "what_users_hate": ["complaint 1", "complaint 2", "complaint 3"],
  "what_users_love": ["positive 1", "positive 2"],
  "opportunity": "One specific strategy to steal their customers by solving their biggest pain point"
}`;

  const raw = await callGroq([{ role: 'user', content: analysisPrompt }], 2048);
  if (raw.startsWith('__ERR__')) return NextResponse.json({ error: 'AI provider returned nothing. Check Groq key/rate limit.' }, { status: 502 });

  let analysis = extractObject(raw);
  if (!analysis || !Array.isArray(analysis.what_users_hate)) {
    analysis = {
      what_users_hate: ['Could not extract structured complaints'],
      what_users_love: [],
      opportunity: 'Analysis failed to parse — try a different rival or retry.'
    };
  }
  analysis.source = source;

  await supabaseAdmin
    .from('competitors')
    .update({ review_analysis: analysis })
    .eq('url', url)
    .eq('user_id', userId);

  return NextResponse.json({ success: true, analysis });
}