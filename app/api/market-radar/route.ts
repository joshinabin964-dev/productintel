import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

async function readText(url: string) {
  try {
    const res = await fetch(`https://r.jina.ai/${url}`, { headers: { 'Accept': 'text/plain', 'X-Timeout': '12' } });
    if (!res.ok) return '';
    return await res.text();
  } catch (e) { return ''; }
}

async function jinaSearch(query: string) {
  try {
    const res = await fetch(`https://s.jina.ai/${encodeURIComponent(query)}`, { headers: { 'Accept': 'application/json', 'X-Timeout': '12' } });
    if (!res.ok) return [];
    const data = await res.json();
    const arr = Array.isArray(data?.data) ? data.data : (data?.data?.content ? [data.data] : []);
    return arr.map((d: any) => ({ title: d.title || '', url: d.url || '', content: (d.content || d.description || '').substring(0, 500) }));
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

async function resolveNiche(userId: string, manualNiche?: string): Promise<string> {
  if (manualNiche && manualNiche.trim().length > 3) {
    await supabaseAdmin.from('market_intel_cache').upsert({ 
      user_id: userId, niche: manualNiche.trim(), updated_at: new Date().toISOString() 
    }, { onConflict: 'user_id' });
    return manualNiche.trim();
  }

  const { data: cache } = await supabaseAdmin.from('market_intel_cache').select('niche').eq('user_id', userId).single();
  if (cache?.niche && cache.niche.length > 3 && !cache.niche.includes('vercel')) return cache.niche;

  const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url').eq('user_id', userId).single();
  if (!onboarding?.product_url) return 'SaaS startup';

  const site = await readText(onboarding.product_url);
  const brand = onboarding.product_url.replace(/^https?:\/\//, '').split('/')[0];
  const prompt = site
    ? `Based on this product website content, what is the 2-4 word market niche/category? Return ONLY the phrase.\n\n${site.substring(0, 1500)}`
    : `The product domain is "${brand}". Infer its most likely market niche in 2-4 words. Return ONLY the phrase.`;
  let niche = (await callGroq([{ role: 'user', content: prompt }], 100)).trim().replace(/^["']|["']$/g, '');
  if (!niche || niche.length > 40) niche = 'SaaS startup';

  await supabaseAdmin.from('market_intel_cache').upsert({ user_id: userId, niche, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  return niche;
}

// 🔥 FIX: Use searchQuery (keywords) instead of the full niche phrase
async function liveNews(searchQuery: string) {
  const rss = `https://news.google.com/rss/search?q=${encodeURIComponent(searchQuery)}+when:14d&hl=en-US&gl=US&ceid=US:en`;
  const raw = await readText(rss);
  const items: any[] = [];
  const re = /<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>[\s\S]*?<pubDate>([\s\S]*?)<\/pubDate>[\s\S]*?<\/item>/gi;
  let m;
  while ((m = re.exec(raw)) && items.length < 20) {
    const title = m[1].replace(/&amp;/g, '&').replace(/<!\[CDATA\[|\]\]>/g, '').trim();
    const url = m[2].trim();
    const date = m[3].trim();
    if (title && url) items.push({ title, url, date, source_type: 'News' });
  }
  return items;
}

async function liveReddit(searchQuery: string) {
  const raw = await readText(`https://www.reddit.com/search/?q=${encodeURIComponent(searchQuery)}&sort=new`);
  const items: any[] = [];
  const re = /\[([^\]]{10,120})\]\((https:\/\/www\.reddit\.com\/r\/[^)]+)\)/g;
  let m;
  while ((m = re.exec(raw)) && items.length < 10) {
    items.push({ title: m[1], url: m[2], date: 'recent', source_type: 'Reddit' });
  }
  return items;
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

  // 🔥 FIX: Extract broad keywords so we don't fail on long phrases
  const keywordPrompt = `Extract 2 short, broad search keywords (1-2 words max each) from this niche: "${niche}". Return ONLY a JSON array of strings. Example: ["marketplace", "P2P trends"]`;
  let keywords = ["marketplace", "trends"]; 
  try {
    const kwRaw = await callGroq([{ role: 'user', content: keywordPrompt }], 100);
    const kwMatch = kwRaw.match(/\[[\s\S]*\]/);
    if (kwMatch) keywords = JSON.parse(kwMatch[0]);
  } catch (e) {}
  
  const searchQuery = keywords.join(' OR ');

  const [news, reddit, search] = await Promise.all([
    liveNews(searchQuery),
    liveReddit(searchQuery),
    jinaSearch(`${niche} trends opportunities 2026`),
  ]);
  const searchItems = (search || []).map((s: any) => ({ ...s, source_type: 'Web' }));

  const all = [...news, ...reddit, ...searchItems].filter(r => r.url);
  
  // 🔥 FIX: If live scan fails, use a fallback generic query so the user always gets results
  if (all.length === 0) {
    const fallbackSearch = await jinaSearch(`${keywords[0]} industry news`);
    const fallbackItems = (fallbackSearch || []).map((s: any) => ({ ...s, source_type: 'Web' }));
    if (fallbackItems.length === 0) {
       return NextResponse.json({ error: `Live scan found nothing. Try a broader niche.` }, { status: 400 });
    }
    all.push(...fallbackItems);
  }

  const prompt = `You are a Market Intelligence Analyst. Below are LIVE, dated web results about the "${niche}" space.

${all.slice(0, 30).map(r => `- [${r.source_type}] ${r.title}\n  URL: ${r.url}\n  Date: ${r.date}`).join('\n\n')}

Identify the 5 most actionable market shifts RIGHT NOW. Rules:
- "evidence_url" MUST be copied exactly from a URL above. Never invent a URL.
- threat_level 1-10 (how much it could hurt the business). opportunity_score 1-10 (how fast they can capitalize).
- counter_move = the specific action to take THIS WEEK.
- freshness_days = how recent based on the date above.

Output ONLY valid JSON:
{"signals":[{"title":"...","source_type":"News|Reddit|Web","summary":"...","threat_level":<1-10>,"opportunity_score":<1-10>,"counter_move":"...","evidence_url":"...","freshness_days":<int>}],"summary":"one sentence on overall market state"}`;

  const raw = await callGroq([{ role: 'user', content: prompt }], 3000);
  if (raw.startsWith('__ERR__')) return NextResponse.json({ error: 'AI provider failed.' }, { status: 502 });

  const result = extractObject(raw);
  if (!result || !Array.isArray(result.signals)) return NextResponse.json({ error: 'Failed to parse live signals.' }, { status: 500 });

  const validUrls = new Set(all.map(a => a.url));
  result.signals = result.signals.filter((s: any) => validUrls.has(s.evidence_url));

  const { data: saved, error } = await supabaseAdmin.from('market_radar').insert({
    user_id: userId, niche, signals: result.signals, sources_scanned: [news.length ? 'News' : '', reddit.length ? 'Reddit' : '', searchItems.length ? 'Web' : ''].filter(Boolean), last_scanned_at: new Date().toISOString()
  }).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json(saved);
}