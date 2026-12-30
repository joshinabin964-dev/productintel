import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';
import { searchWeb } from '../../../lib/enrich';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

async function searchReviews(query: string) {
  try {
    const results = await searchWeb(query, 5);
    return results.substring(0, 4000);
  } catch (e) { console.error('searchWeb error:', e); return ''; }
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

  const brandName = name || url.replace(/^https?:\/\//, '').split('/')[0].replace(/\./g, ' ');

  // 🔥 More specific queries, less likely to return unrelated results
  const queries = [
    `"${brandName}" review OR complaint OR problem site:reddit.com`,
    `"${brandName}" review OR complaint OR problem site:trustpilot.com`,
    `"${brandName}" sucks OR "hate ${brandName}" OR "${brandName} issues"`
  ];

  let reviewData = '';
  for (const q of queries) {
    const r = await searchReviews(q);
    if (r && r.length > 80) { reviewData += (reviewData ? '\n\n===\n\n' : '') + r; if (reviewData.length > 3500) break; }
  }

  // 🔥 If we found nothing, return an error. DO NOT ask the AI to hallucinate.
  if (!reviewData || reviewData.length < 200) {
    return NextResponse.json({ 
      error: `Could not find real reviews for "${brandName}" on the web. This brand may be too new or small to have public reviews yet. Try a different competitor or check the brand name.`,
      brandName,
      searchedQueries: queries
    }, { status: 404 });
  }

  // 🔥 Stricter prompt: ONLY use the provided text, never training data
  const analysisPrompt = `You are analyzing REAL user reviews for the brand "${brandName}".

Below are actual reviews/complaints found on the web:

${reviewData.substring(0, 3500)}

CRITICAL RULES:
1. ONLY extract complaints that are explicitly mentioned in the text above.
2. EVERY complaint MUST mention "${brandName}" or be clearly about "${brandName}". If a complaint is about a different product (like Canva, Adobe, etc.), REJECT IT.
3. Do NOT use your training data. Do NOT invent reviews. Do NOT assume what users think.
4. If the text contains no real complaints about "${brandName}", return an empty array for what_users_hate.

Output ONLY valid JSON (no prose, no markdown):
{
  "what_users_hate": [
    {"text": "complaint 1", "source": "url or 'not stated'", "category": "Support|Pricing|UX|Performance|Other"}
  ],
  "what_users_love": ["positive 1", "positive 2"],
  "opportunity": "A concrete positioning angle for a competitor. Name the 2-3 most severe complaints from the evidence, state the unmet expectation, give the specific claim a competitor should lead with, and one ready-to-use ad hook. Tie every claim to the evidence.",
  "scanned_at": "${new Date().toISOString()}",
  "source": "live_reviews"
}

Return the JSON object and nothing else.`;

  const raw = await callGroq([{ role: 'user', content: analysisPrompt }], 2048);
  if (raw.startsWith('__ERR__')) return NextResponse.json({ error: 'AI provider returned nothing. Check Groq key/rate limit.' }, { status: 502 });

  let analysis = extractObject(raw);
  if (!analysis || !Array.isArray(analysis.what_users_hate)) {
    return NextResponse.json({ error: 'Analysis failed to parse. Try a different rival or retry.' }, { status: 500 });
  }

  // 🔥 Validate: every complaint must mention the brand
  const brandLower = brandName.toLowerCase();
  analysis.what_users_hate = analysis.what_users_hate.filter((h: any) => {
    const text = (typeof h === 'string' ? h : h?.text || '').toLowerCase();
    return text.includes(brandLower) || text.includes('the product') || text.includes('the service');
  });

  if (!hasRealContent(analysis)) {
    return NextResponse.json({ 
      error: `Found web content but no real complaints about "${brandName}". The reviews may be for a different product.`,
      brandName
    }, { status: 422 });
  }

  analysis.source = 'live_reviews';
  if (!analysis.scanned_at) analysis.scanned_at = new Date().toISOString();

  await supabaseAdmin.from('competitors').update({ review_analysis: analysis }).eq('url', url).eq('user_id', userId);
  return NextResponse.json({ success: true, analysis, cached: false });
}