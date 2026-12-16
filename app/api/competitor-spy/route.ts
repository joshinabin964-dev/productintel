import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

async function scrapeUrl(url: string) {
  try {
    const cleanUrl = url.startsWith('http') ? url : `https://${url}`;
    const res = await fetch(`https://r.jina.ai/${cleanUrl}`, { headers: { 'Accept': 'text/plain', 'X-Timeout': '10' } });
    if (!res.ok) return null;
    const text = await res.text();
    return (text && text.length > 50) ? text.substring(0, 2500) : null;
  } catch (e) { return null; }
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
  const first = t.indexOf('[');
  const last = t.lastIndexOf(']');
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
  const first = t.indexOf('{');
  const last = t.lastIndexOf('}');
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

function cleanUrl(u: string) {
  let s = (u || '').trim().replace(/[)\]'"`.,]+$/g, '');
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s.replace(/^\/+/, '');
  return s;
}

// 🔥 GET: Fetch saved competitors
export async function GET(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { data, error } = await supabaseAdmin
    .from('competitors').select('*').eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data || []);
}

// 🔥 POST: discover | analyze | add
export async function POST(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { action, url } = await request.json();

  // --- ACTION: add (manual, 0 AI cost) ---
  if (action === 'add') {
    if (!url) return NextResponse.json({ error: 'No URL provided' }, { status: 400 });
    const clean = cleanUrl(url);
    
    // 🔥 SYSTEMIC FIX: Check if exists before inserting
    const { data: existing } = await supabaseAdmin.from('competitors').select('url').eq('user_id', userId);
    if (existing?.some(e => e.url === clean)) {
      return NextResponse.json({ success: true, message: 'Already tracked' });
    }
    
    const { error } = await supabaseAdmin.from('competitors').insert({ user_id: userId, url: clean, status: 'pending' });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  }

  // --- ACTION: discover (reasoning model, HIGH token ceiling) ---
  if (action === 'discover') {
    const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url').eq('user_id', userId).single();
    if (!onboarding?.product_url) return NextResponse.json({ error: 'Connect a product URL first.' }, { status: 400 });

    const userSite = await scrapeUrl(onboarding.product_url);
    const brand = onboarding.product_url.replace(/^https?:\/\//, '').split('/')[0];

    // 🔥 SYSTEMIC FIX: Fetch existing rivals to prevent duplicates
    const { data: existing } = await supabaseAdmin.from('competitors').select('url').eq('user_id', userId);
    const existingUrls = new Set((existing || []).map((e: any) => e.url));

    const prompt = `You are a competitive intelligence analyst.
Product website: ${brand}
${userSite ? 'Extracted page content:\n' + userSite.substring(0, 1800) : 'No page content available — infer the product category from the domain name alone.'}

Task: Identify the 3 most direct REAL competitor companies (existing, well-known businesses) and their official website domains.
RULES:
- Even if the page is blank, make your best educated guess about the product category from the domain name and return real competitors for that category.
- NEVER return an empty list. Always return exactly 3 real companies.
- Output ONLY a JSON array, no prose, no markdown:
[{"name":"Company","url":"https://domain.com"}]`;

    const raw = await callGroq([{ role: 'user', content: prompt }], 1024);
    if (raw.startsWith('__ERR__')) return NextResponse.json({ error: 'AI provider returned nothing. Check Groq key/rate limit.' }, { status: 502 });

    const candidates = extractArray(raw);
    const toSave: any[] = [];
    
    // 🔥 SYSTEMIC FIX: Filter out duplicates before saving
    for (const c of candidates) {
      const cu = cleanUrl(c.url || '');
      if (!cu || cu.includes(brand) || existingUrls.has(cu) || toSave.some(t => t.url === cu)) continue;
      toSave.push({ user_id: userId, url: cu, name: c.name || null, status: 'pending' });
      if (toSave.length >= 3) break;
    }

    if (toSave.length > 0) {
      const { error } = await supabaseAdmin.from('competitors').insert(toSave);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ success: true, found: toSave.length });
  }

  // --- ACTION: analyze (deep dive, HIGH token ceiling) ---
  if (action === 'analyze' && url) {
    // 🔥 COST-SAFE: fresh cache hit = zero API cost
    const { data: existing } = await supabaseAdmin
      .from('competitors').select('analysis, updated_at').eq('url', url).eq('user_id', userId).single();
    if (existing?.analysis && existing?.updated_at) {
      const isFresh = (Date.now() - new Date(existing.updated_at).getTime()) < CACHE_TTL_MS;
      if (isFresh) return NextResponse.json({ success: true, analysis: existing.analysis, cached: true });
    }

    const content = await scrapeUrl(url);
    if (!content) return NextResponse.json({ error: 'Could not scrape this URL. Try a different competitor.' }, { status: 400 });

    const analysisPrompt = `You are a ruthless market analyst. Analyze this competitor website: ${url}
Content:
${content.substring(0, 2500)}

Output ONLY valid JSON, no prose, no markdown, matching EXACTLY this shape:
{
  "pricing_summary": "string",
  "core_features": ["Feature (Source: /path)", "Feature (Source: not stated)"],
  "fatal_flaws": ["Flaw (Source: /path)", "Flaw (Source: not stated)"],
  "kill_shot": "string",
  "scanned_at": "${new Date().toISOString()}"
}

RULES:
- For every item in core_features and fatal_flaws, append "(Source: /path)" when the content shows it, or "(Source: not stated)" when it does NOT. NEVER omit an item just because a source is missing.
- Only state facts supported by the content above. If pricing is not shown, write "Not publicly available on homepage".
- Return the JSON object and nothing else.`;

    const raw = await callGroq([{ role: 'user', content: analysisPrompt }], 2048);
    if (raw.startsWith('__ERR__')) return NextResponse.json({ error: 'AI provider returned nothing.' }, { status: 502 });

    const analysis = extractObject(raw);

    if (!analysis || !analysis.pricing_summary) {
      return NextResponse.json({ error: 'Analysis failed to parse. The site content may be too thin — try Refresh (re-scan) or a different URL.' }, { status: 500 });
    }
    if (!analysis.scanned_at) analysis.scanned_at = new Date().toISOString();

    await supabaseAdmin.from('competitors').update({
      analysis, status: 'completed', updated_at: new Date().toISOString()
    }).eq('url', url).eq('user_id', userId);

    return NextResponse.json({ success: true, analysis, cached: false });
  }

  return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
}