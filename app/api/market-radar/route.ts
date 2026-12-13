import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

const JINA_HEADERS = () => ({
  'Accept': 'application/json',
  'X-Timeout': '15',
  ...(process.env.JINA_API_KEY ? { 'Authorization': `Bearer ${process.env.JINA_API_KEY}` } : {}),
});

async function jinaSearch(query: string) {
  try {
    const res = await fetch(`https://s.jina.ai/${encodeURIComponent(query)}`, { headers: JINA_HEADERS() });
    if (!res.ok) { console.error('Jina search status', res.status); return []; }
    const data = await res.json();
    const arr = Array.isArray(data?.data) ? data.data : [];
    return arr.map((d: any) => ({
      title: d.title || '',
      url: d.url || '',
      content: (d.content || d.description || '').substring(0, 600),
      date: d.published || 'recent',
    }));
  } catch (e) { console.error('Jina Search Error:', e); return []; }
}

async function callGroq(messages: any[], maxTokens = 3000) {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'openai/gpt-oss-120b', messages, temperature: 0.5, max_tokens: maxTokens }),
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

async function resolveNiche(userId: string, manualNiche?: string): Promise<string> {
  if (manualNiche && manualNiche.trim().length > 3) {
    await supabaseAdmin.from('market_intel_cache').upsert(
      { user_id: userId, niche: manualNiche.trim(), updated_at: new Date().toISOString() },
      { onConflict: 'user_id' }
    );
    return manualNiche.trim();
  }
  const { data: cache } = await supabaseAdmin.from('market_intel_cache').select('niche').eq('user_id', userId).single();
  if (cache?.niche && cache.niche.length > 3 && !cache.niche.includes('vercel')) return cache.niche;
  const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url').eq('user_id', userId).single();
  if (!onboarding?.product_url) return 'SaaS startup';
  const brand = onboarding.product_url.replace(/^https?:\/\//, '').split('/')[0];
  let niche = (await callGroq([{ role: 'user', content: `The product domain is "${brand}". Infer its most likely market niche in 2-4 words. Return ONLY the phrase.` }], 100))
    .trim().replace(/^["']|["']$/g, '');
  if (!niche || niche.length > 40) niche = 'SaaS startup';
  await supabaseAdmin.from('market_intel_cache').upsert({ user_id: userId, niche, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  return niche;
}

export async function GET(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { data, error } = await supabaseAdmin.from('market_radar').select('*').eq('user_id', userId).order('last_scanned_at', { ascending: false }).limit(1).single();
  if (error && error.code !== 'PGRST116') return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data || null);
}

export async function POST(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { niche: manualNiche } = await request.json();
  const niche = await resolveNiche(userId, manualNiche);

  let keywords = [niche.split(' ')[0], niche.split(' ')[1] || 'trends'];
  try {
    const kwRaw = await callGroq([{ role: 'user', content: `Extract 2 short broad search keywords (1-2 words each) from this niche: "${niche}". Return ONLY a JSON array of strings. Example: ["marketplace","P2P trends"]` }], 100);
    const m = kwRaw.match(/\[[\s\S]*\]/);
    if (m) keywords = JSON.parse(m[0]);
  } catch (e) {}

  const [s1, s2, s3] = await Promise.all([
    jinaSearch(niche),
    jinaSearch(`${keywords[0]} news`),
    jinaSearch(`${keywords[1] || 'industry'} trends 2026`),
  ]);

  const map = new Map<string, any>();
  [...s1, ...s2, ...s3].forEach(it => { if (it.url && it.title) map.set(it.url, { ...it, source_type: 'Web' }); });
  const all = Array.from(map.values());

  if (all.length === 0) {
    return NextResponse.json({ error: `Live scan found nothing for "${niche}". ${process.env.JINA_API_KEY ? 'Try a broader niche.' : '⚠️ JINA_API_KEY missing — add it in Vercel env vars.'}` }, { status: 400 });
  }

  const prompt = `You are a Market Intelligence Analyst. Below are LIVE web results about the "${niche}" space.

${all.slice(0, 25).map(r => `- [${r.source_type}] ${r.title}\n  URL: ${r.url}\n  Date: ${r.date}`).join('\n\n')}

Identify the 5 most actionable market shifts RIGHT NOW. Rules:
- "evidence_url" MUST be copied exactly from a URL above. Never invent a URL.
- threat_level 1-10, opportunity_score 1-10, counter_move = specific action THIS WEEK, freshness_days = 1-30.

Output ONLY valid JSON:
{"signals":[{"title":"...","source_type":"Web","summary":"...","threat_level":<1-10>,"opportunity_score":<1-10>,"counter_move":"...","evidence_url":"...","freshness_days":<int>}],"summary":"one sentence on overall market state"}`;

  const raw = await callGroq([{ role: 'user', content: prompt }], 3000);
  if (raw.startsWith('__ERR__')) return NextResponse.json({ error: 'AI provider failed.' }, { status: 502 });

  const result = extractObject(raw);
  if (!result || !Array.isArray(result.signals)) return NextResponse.json({ error: 'Failed to parse live signals.' }, { status: 500 });

  const validUrls = new Set(all.map(a => a.url));
  result.signals = result.signals.filter((s: any) => validUrls.has(s.evidence_url));

  const { data: saved, error } = await supabaseAdmin.from('market_radar').insert({
    user_id: userId, niche, signals: result.signals, sources_scanned: ['Web Search'], last_scanned_at: new Date().toISOString(),
  }).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json(saved);
}