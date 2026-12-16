import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const JINA_HEADERS = () => ({
  'Accept': 'application/json',
  'X-Timeout': '12',
  ...(process.env.JINA_API_KEY ? { 'Authorization': `Bearer ${process.env.JINA_API_KEY}` } : {}),
});

async function jinaSearch(query: string) {
  try {
    const res = await fetch(`https://s.jina.ai/${encodeURIComponent(query)}`, { headers: JINA_HEADERS() });
    if (!res.ok) return '';
    const data = await res.json();
    const arr = Array.isArray(data?.data) ? data.data : (data?.data?.content ? [data.data] : []);
    const text = arr.map((d: any) => `${d.title || ''}\n${d.url || ''}\n${d.content || d.description || ''}`.trim()).filter(Boolean).join('\n\n---\n\n');
    return text.substring(0, 4000);
  } catch (e) { console.error('jinaSearch error:', e); return ''; }
}

async function scrapeUrl(url: string) {
  try {
    const cleanUrl = url.startsWith('http') ? url : `https://${url}`;
    const res = await fetch(`https://r.jina.ai/${cleanUrl}`, { headers: { 'Accept': 'text/plain', 'X-Timeout': '10' } });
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
      body: JSON.stringify({ model: 'openai/gpt-oss-120b', messages, temperature: 0.3, max_tokens: maxTokens })
    });
    const data = await res.json();
    if (data.error) return `__ERR__${data.error.message}`;
    return data.choices?.[0]?.message?.content || '';
  } catch (e) { return `__ERR__network`; }
}

function extractObject(text: string): any {
  if (!text) return null;
  const t = text.replace(/```json/gi, '').replace(/```/g, '');
  const first = t.indexOf('{'); const last = t.lastIndexOf('}');
  if (first !== -1 && last > first) {
    const slice = t.slice(first, last + 1);
    try { return JSON.parse(slice); } catch (e) {}
    try { return JSON.parse(slice.replace(/,\s*([}\]])/g, '$1')); } catch (e) {}
  }
  return null;
}

function hasRealContent(a: any): boolean {
  if (!a) return false;
  const hates = Array.isArray(a.what_users_hate) ? a.what_users_hate.filter((h: any) => {
    const text = typeof h === 'string' ? h : h?.text;
    return text && !/could not extract|failed to parse/i.test(text);
  }) : [];
  return hates.length > 0 || (a.opportunity && !/failed to parse/i.test(a.opportunity));
}

export async function GET(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { data, error } = await supabaseAdmin.from('competitors').select('*').eq('user_id', userId).order('created_at', { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data || []);
}

export async function POST(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { url, name } = await request.json();
  if (!url) return NextResponse.json({ error: 'No URL provided' }, { status: 400 });

  const { data: existing } = await supabaseAdmin.from('competitors').select('review_analysis').eq('url', url).eq('user_id', userId).single();
  if (existing?.review_analysis) {
    const scannedAt = existing.review_analysis.scanned_at;
    const isFresh = scannedAt ? (Date.now() - new Date(scannedAt).getTime()) < CACHE_TTL_MS : false;
    if (isFresh && hasRealContent(existing.review_analysis)) {
      return NextResponse.json({ success: true, analysis: existing.review_analysis, cached: true });
    }
  }

  const brandName = name || url.replace(/^https?:\/\//, '').split('/')[0];

  const queries = [
    `site:reddit.com OR site:trustpilot.com OR site:g2.com "${brandName}" complaints OR sucks OR review`,
    `"${brandName}" customer support issues OR pricing problems OR bugs`
  ];

  let reviewData = '';
  for (const q of queries) {
    const r = await jinaSearch(q);
    if (r && r.length > 80) { reviewData += (reviewData ? '\n\n===\n\n' : '') + r; if (reviewData.length > 3500) break; }
  }

  let source = 'live';
  let contextBlock = reviewData;

  if (!contextBlock || contextBlock.length < 120) {
    const site = await scrapeUrl(url);
    if (!site) return NextResponse.json({ error: 'Could not find reviews and could not read the competitor site. Try a different rival.' }, { status: 400 });
    source = 'synthesis';
    contextBlock = `SCRAPED COMPETITOR SITE (${url}):\n${site}\n\n(No live review feed was available; use your knowledge of ${brandName}'s public reputation plus the site above.)`;
  }

  // 🔥 SHARPER OPPORTUNITY PROMPT
  const analysisPrompt = `You are a ruthless market analyst studying ${brandName}.
${source === 'live' ? 'Below are REAL user reviews/complaints pulled from the web:' : 'Below is the competitor site content plus your knowledge of their public reputation:'}

${contextBlock.substring(0, 3500)}

Output ONLY valid JSON (no prose, no markdown):
{
  "what_users_hate": [
    {"text": "complaint 1", "source": "url or 'not stated'", "category": "Support|Pricing|UX|Performance|Other"},
    {"text": "complaint 2", "source": "url or 'not stated'", "category": "Support|Pricing|UX|Performance|Other"}
  ],
  "what_users_love": ["positive 1", "positive 2"],
  "opportunity": "A concrete positioning + marketing angle for a real business that already competes with ${brandName}. Do NOT suggest launching a brand-new product from scratch. Instead: (1) name the 2-3 most severe, repeated complaints from the evidence, (2) state the exact unmet expectation behind them, (3) give the specific claim/offer a competitor should lead with in their ads and landing page to poach these users, and (4) one ready-to-use ad hook sentence. Tie every claim to the evidence — no generic advice.",
  "scanned_at": "${new Date().toISOString()}"
}

RULES:
1. For every complaint in what_users_hate, you MUST include a source URL if it was in the text, or "not stated" if not.
2. Never invent complaints. Only use what is in the text.
3. Return the JSON object and nothing else.`;

  const raw = await callGroq([{ role: 'user', content: analysisPrompt }], 2048);
  if (raw.startsWith('__ERR__')) return NextResponse.json({ error: 'AI provider returned nothing. Check Groq key/rate limit.' }, { status: 502 });

  let analysis = extractObject(raw);
  if (!analysis || !Array.isArray(analysis.what_users_hate)) {
    return NextResponse.json({ error: 'Analysis failed to parse. Try a different rival or retry.' }, { status: 500 });
  }
  if (!hasRealContent(analysis)) {
    return NextResponse.json({ error: 'Could not extract real complaints from this site. It may have no public reviews.' }, { status: 422 });
  }

  analysis.source = source;
  if (!analysis.scanned_at) analysis.scanned_at = new Date().toISOString();

  await supabaseAdmin.from('competitors').update({ review_analysis: analysis }).eq('url', url).eq('user_id', userId);
  return NextResponse.json({ success: true, analysis, cached: false });
}