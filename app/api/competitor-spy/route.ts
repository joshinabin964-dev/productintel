import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const JINA_HEADERS = () => ({
  'Accept': 'application/json',
  'X-Timeout': '12',
  ...(process.env.JINA_API_KEY ? { 'Authorization': `Bearer ${process.env.JINA_API_KEY}` } : {}),
});

// 🔥 SINGLE SOURCE OF TRUTH for URL identity — used on insert, update, and compare
function normalizeUrl(u: string): string {
  let s = (u || '').trim().toLowerCase();
  s = s.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
  return s;
}
function displayUrl(u: string): string {
  let s = (u || '').trim().replace(/[)\]'"`.,]+$/g, '');
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s.replace(/^\/+/, '');
  return s;
}

function looksBlocked(text: string): boolean {
  if (!text || text.trim().length < 300) return true;
  const head = text.toLowerCase().slice(0, 600);
  const blockPhrases = ['just a moment','access denied','are you a robot','cloudflare','captcha','enable cookies','enable javascript','403 forbidden','404 not found','error 403','error 404','request blocked','too many requests','rate limit'];
  return blockPhrases.some(p => head.includes(p));
}

async function scrapeUrl(url: string) {
  try {
    const res = await fetch(`https://r.jina.ai/${url}`, { headers: { 'Accept': 'text/plain', 'X-Timeout': '10' } });
    if (!res.ok) return null;
    const text = await res.text();
    if (looksBlocked(text)) return null;
    return text.substring(0, 2500);
  } catch (e) { return null; }
}

async function jinaSearch(query: string) {
  try {
    const res = await fetch(`https://s.jina.ai/${encodeURIComponent(query)}`, { headers: JINA_HEADERS() });
    if (!res.ok) return '';
    const data = await res.json();
    const arr = Array.isArray(data?.data) ? data.data : [];
    return arr.map((d: any) => `${d.title || ''}\n${d.content || d.description || ''}`.trim()).filter(Boolean).join('\n\n---\n\n').substring(0, 2500);
  } catch (e) { return ''; }
}

async function callGroq(messages: any[], maxTokens = 1024) {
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

function extractArray(text: string): any[] {
  if (!text) return [];
  const t = text.replace(/```json/gi, '').replace(/```/g, '');
  const first = t.indexOf('['); const last = t.lastIndexOf(']');
  if (first !== -1 && last > first) {
    const slice = t.slice(first, last + 1);
    try { const j = JSON.parse(slice); if (Array.isArray(j)) return j; } catch (e) {}
    try { const j = JSON.parse(slice.replace(/,\s*([}\]])/g, '$1')); if (Array.isArray(j)) return j; } catch (e) {}
  }
  return [];
}

function extractObject(text: string): any {
  if (!text) return null;
  const t = text.replace(/```json/gi, '').replace(/```/g, '');
  const first = t.indexOf('{'); const last = t.lastIndexOf('}');
  if (first === -1 || last <= first) return null;
  const slice = t.slice(first, last + 1);
  try { return JSON.parse(slice); } catch (e) {}
  try { return JSON.parse(slice.replace(/,\s*([}\]])/g, '$1')); } catch (e) {}
  const blocks = t.match(/\{[\s\S]*?\}/g) || [];
  for (const b of blocks) {
    try { const j = JSON.parse(b); if (j && (j.pricing_summary || j.core_features || j.kill_shot)) return j; } catch (e) {}
    try { const j = JSON.parse(b.replace(/,\s*([}\]])/g, '$1')); if (j && (j.pricing_summary || j.core_features || j.kill_shot)) return j; } catch (e) {}
  }
  return null;
}

function hasRealContent(a: any): boolean {
  if (!a) return false;
  const feats = Array.isArray(a.core_features) ? a.core_features.filter((f: string) => f && !/not stated|not publicly/i.test(f)) : [];
  const flaws = Array.isArray(a.fatal_flaws) ? a.fatal_flaws.filter((f: string) => f && !/not stated/i.test(f)) : [];
  const pricing = a.pricing_summary && !/not publicly available/i.test(a.pricing_summary);
  return (feats.length + flaws.length) > 0 || !!pricing;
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
  const { action, url } = await request.json();

  if (action === 'add') {
    if (!url) return NextResponse.json({ error: 'No URL provided' }, { status: 400 });
    const disp = displayUrl(url);
    const norm = normalizeUrl(url);
    const { data: existing } = await supabaseAdmin.from('competitors').select('url').eq('user_id', userId);
    if (existing?.some(e => normalizeUrl(e.url) === norm)) return NextResponse.json({ success: true, message: 'Already tracked' });
    const { error } = await supabaseAdmin.from('competitors').insert({ user_id: userId, url: disp, status: 'pending' });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  }

  if (action === 'discover') {
    const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url').eq('user_id', userId).single();
    if (!onboarding?.product_url) return NextResponse.json({ error: 'Connect a product URL first.' }, { status: 400 });
    const userSite = await scrapeUrl(onboarding.product_url);
    const brand = onboarding.product_url.replace(/^https?:\/\//, '').split('/')[0];
    const { data: existing } = await supabaseAdmin.from('competitors').select('url').eq('user_id', userId);
    const existingNorm = new Set((existing || []).map((e: any) => normalizeUrl(e.url)));
    const prompt = `You are a competitive intelligence analyst.
Product website: ${brand}
${userSite ? 'Extracted page content:\n' + userSite.substring(0, 1800) : 'No page content available — infer the product category from the domain name alone.'}

Task: Identify the 3 most direct REAL competitor companies and their official website domains.
RULES:
- Even if the page is blank, make your best educated guess from the domain and return real competitors.
- NEVER return an empty list. Always return exactly 3 real companies.
- Output ONLY a JSON array, no prose, no markdown:
[{"name":"Company","url":"https://domain.com"}]`;
    const raw = await callGroq([{ role: 'user', content: prompt }], 1024);
    if (raw.startsWith('__ERR__')) return NextResponse.json({ error: 'AI provider returned nothing. Check Groq key/rate limit.' }, { status: 502 });
    const candidates = extractArray(raw);
    const toSave: any[] = [];
    const seen = new Set<string>();
    for (const c of candidates) {
      const norm = normalizeUrl(c.url || '');
      if (!norm || norm.includes(normalizeUrl(brand)) || existingNorm.has(norm) || seen.has(norm)) continue;
      seen.add(norm);
      toSave.push({ user_id: userId, url: displayUrl(c.url || ''), name: c.name || null, status: 'pending' });
      if (toSave.length >= 3) break;
    }
    if (toSave.length > 0) {
      const { error } = await supabaseAdmin.from('competitors').insert(toSave);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ success: true, found: toSave.length });
  }

  if (action === 'analyze' && url) {
    const norm = normalizeUrl(url);
    // 🔥 find the row by NORMALIZED url (handles www/https/trailing-slash dupes)
    const { data: allRows } = await supabaseAdmin.from('competitors').select('id, url, analysis, updated_at').eq('user_id', userId);
    const row = (allRows || []).find(r => normalizeUrl(r.url) === norm);

    if (row?.analysis && row?.updated_at) {
      const isFresh = (Date.now() - new Date(row.updated_at).getTime()) < CACHE_TTL_MS;
      if (isFresh && hasRealContent(row.analysis)) return NextResponse.json({ success: true, analysis: row.analysis, cached: true });
    }

    const brand = norm.split('/')[0];
    let content = await scrapeUrl(url);
    let source = 'direct';
    if (!content) {
      const search = await jinaSearch(`${brand} pricing features plans reviews`);
      if (search && search.length > 200) { content = search; source = 'search-fallback'; }
    }
    if (!content) return NextResponse.json({ error: 'This site blocks automated access (403/CAPTCHA) and no public intel was found. Try a different competitor, or paste a public review/pricing page URL.' }, { status: 422 });

    const analysisPrompt = `You are a ruthless market analyst. Analyze this competitor: ${url}
${source === 'search-fallback' ? '(NOTE: Direct site access was blocked. Data below is from public articles/reviews. Only state what the data supports; mark unsupported items as "(Source: not stated)".)' : ''}
Content:
${content.substring(0, 2500)}

Output ONLY valid JSON, no prose, no markdown, matching EXACTLY:
{"pricing_summary":"string","core_features":["Feature (Source: /path)"],"fatal_flaws":["Flaw (Source: /path)"],"kill_shot":"string","scanned_at":"${new Date().toISOString()}","data_source":"${source}"}
RULES:
- Append "(Source: /path)" when shown, else "(Source: not stated)". NEVER omit an item for missing source.
- Only state facts supported by the content. If pricing not shown, write "Not publicly available on homepage".
- Return the JSON object and nothing else.`;

    const raw = await callGroq([{ role: 'user', content: analysisPrompt }], 2048);
    if (raw.startsWith('__ERR__')) return NextResponse.json({ error: 'AI provider returned nothing.' }, { status: 502 });
    const analysis = extractObject(raw);
    if (!analysis || !hasRealContent(analysis)) return NextResponse.json({ error: 'Could not extract usable competitor data. It may be blocked or too thin. Try a different URL or paste a public pricing/review page.' }, { status: 422 });
    if (!analysis.scanned_at) analysis.scanned_at = new Date().toISOString();

    // 🔥 update by the row's REAL id (not the url string) → guaranteed to hit the displayed card
    const targetId = row?.id;
    if (targetId) {
      const { error } = await supabaseAdmin.from('competitors').update({ analysis, status: 'completed', updated_at: new Date().toISOString() }).eq('id', targetId);
      if (error) return NextResponse.json({ error: 'Saved but failed: ' + error.message }, { status: 500 });
    } else {
      // row didn't exist (edge) → insert completed
      const { error } = await supabaseAdmin.from('competitors').insert({ user_id: userId, url: displayUrl(url), status: 'completed', analysis });
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ success: true, analysis, cached: false });
  }

  return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
}