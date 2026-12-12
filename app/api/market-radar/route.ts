import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

// 🔥 LIVE multi-source search (Jina returns an ARRAY — parsed correctly)
async function jinaSearch(query: string) {
  try {
    const res = await fetch(`https://s.jina.ai/${encodeURIComponent(query)}`, {
      headers: { 'Accept': 'application/json', 'X-Timeout': '12' }
    });
    if (!res.ok) return '';
    const data = await res.json();
    const arr = Array.isArray(data?.data) ? data.data : (data?.data?.content ? [data.data] : []);
    return arr.map((d: any) => ({ title: d.title || '', url: d.url || '', content: (d.content || d.description || '').substring(0, 600) }));
  } catch (e) { return []; }
}

async function callGroq(messages: any[], maxTokens = 3000) {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'openai/gpt-oss-120b', messages, temperature: 0.5, max_tokens: maxTokens })
    });
    const data = await res.json();
    if (data.error) return `__ERR__${data.error.message}`;
    return data.choices?.[0]?.message?.content || '';
  } catch (e) { return `__ERR__network`; }
}

function extractObject(text: string): any {
  if (!text) return null;
  const t = text.replace(/```json/gi, '').replace(/```/g, '');
  const f = t.indexOf('{'); const l = t.lastIndexOf('}');
  if (f !== -1 && l > f) {
    const s = t.slice(f, l + 1);
    try { return JSON.parse(s); } catch (e) {}
    try { return JSON.parse(s.replace(/,\s*([}\]])/g, '$1')); } catch (e) {}
  }
  return null;
}

// 🔥 GET: cached radar + freshness
export async function GET(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { data, error } = await supabaseAdmin.from('market_radar').select('*').eq('user_id', userId).order('last_scanned_at', { ascending: false }).limit(1).single();
  if (error && error.code !== 'PGRST116') return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data || null);
}

// 🔥 POST: LIVE scan across 4 sources, then synthesize
export async function POST(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url').eq('user_id', userId).single();
  const { data: cache } = await supabaseAdmin.from('market_intel_cache').select('niche').eq('user_id', userId).single();
  const niche = cache?.niche || onboarding?.product_url?.replace(/^https?:\/\//, '').split('/')[0] || 'this market';

  // 4 parallel LIVE searches = multi-source intelligence
  const [reddit, news, ph, social] = await Promise.all([
    jinaSearch(`${niche} complaints reddit 2026`),
    jinaSearch(`${niche} news trend emerging 2026`),
    jinaSearch(`${niche} product launch site:producthunt.com`),
    jinaSearch(`${niche} discussion twitter x viral`),
  ]);

  const allResults = [...reddit, ...news, ...ph, ...social].filter(r => r.url);
  if (allResults.length === 0) return NextResponse.json({ error: 'Live scan returned no results. Try again or check your niche.' }, { status: 400 });

  const sources = [
    reddit.length ? 'Reddit' : '', news.length ? 'News' : '', ph.length ? 'Product Hunt' : '', social.length ? 'Social' : ''
  ].filter(Boolean);

  const prompt = `You are a Market Intelligence Analyst. Below are LIVE web results (with real URLs) about the "${niche}" space.

DATA:
${allResults.slice(0, 25).map(r => `- [${r.title}] ${r.url}\n  ${r.content}`).join('\n\n')}

Identify the 5 most actionable market shifts RIGHT NOW. For each, you MUST:
- Use a REAL url from the data above as "evidence_url" (never invent a URL).
- Score threat_level (1-10: how much it could hurt the business) and opportunity_score (1-10: how fast they can capitalize).
- Give a specific counter_move (the exact action to take this week).
- Estimate freshness_days (how recent the signal is).

Output ONLY valid JSON:
{"signals":[{"title":"...","source_type":"Reddit|News|Product Hunt|Social","summary":"...","threat_level":<1-10>,"opportunity_score":<1-10>,"counter_move":"...","evidence_url":"...","freshness_days":<int>}],"summary":"one sentence on overall market state"}`;

  const raw = await callGroq([{ role: 'user', content: prompt }], 3000);
  if (raw.startsWith('__ERR__')) return NextResponse.json({ error: 'AI provider failed.' }, { status: 502 });

  const result = extractObject(raw);
  if (!result || !Array.isArray(result.signals)) return NextResponse.json({ error: 'Failed to parse live signals.' }, { status: 500 });

  const { data: saved, error } = await supabaseAdmin.from('market_radar').insert({
    user_id: userId, niche, signals: result.signals, sources_scanned: sources, last_scanned_at: new Date().toISOString()
  }).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json(saved);
}