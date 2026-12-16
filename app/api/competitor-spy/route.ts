import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

// 🔥 COST-SAFE: 24-hour cache TTL. Prevents re-scraping fresh data.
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
      body: JSON.stringify({ model: 'openai/gpt-oss-120b', messages, temperature: 0.4, max_tokens: maxTokens })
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
    try { const fixed = slice.replace(/,\s*([}\]])/g, '$1'); const j = JSON.parse(fixed); if (Array.isArray(j)) return j; } catch (e) {}
  }
  return [];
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
    const { data: existing } = await supabaseAdmin.from('competitors').select('url').eq('user_id', userId);
    if (existing?.some(e => e.url === clean)) return NextResponse.json({ success: true, message: 'Already tracked' });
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
    const seen = new Set<string>();
    for (const c of candidates) {
      const cu = cleanUrl(c.url || '');
      if (!cu || cu.includes(brand) || seen.has(cu)) continue;
      seen.add(cu);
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
    // 🔥 COST-SAFE: Check if we already have a fresh analysis (< 24h old)
    const { data: existing } = await supabaseAdmin
      .from('competitors')
      .select('analysis, updated_at')
      .eq('url', url)
      .eq('user_id', userId)
      .single();

    if (existing?.analysis && existing?.updated_at) {
      const lastUpdated = new Date(existing.updated_at).getTime();
      const isFresh = (Date.now() - lastUpdated) < CACHE_TTL_MS;
      if (isFresh) {
        // 🔥 CACHE HIT: Return saved data, zero API cost
        return NextResponse.json({ success: true, analysis: existing.analysis, cached: true });
      }
    }

    // 🔥 FAIL-FAST: If scraping fails, return error immediately. No retries.
    const content = await scrapeUrl(url);
    if (!content) return NextResponse.json({ error: 'Could not scrape this URL. Try a different competitor.' }, { status: 400 });

    // 🔥 TRUST SWEEP: Force AI to include source URLs for every pricing tier and feature
    const analysisPrompt = `You are a ruthless market analyst. Analyze this competitor website: ${url}
Content:
${content.substring(0, 2500)}

Output ONLY valid JSON (no prose):
{"pricing_summary":"...","core_features":["..."],"fatal_flaws":["..."],"kill_shot":"..."}

🔥 TRUST & VERIFICATION RULES:
1. For every pricing tier and core feature you extract, you MUST include the exact URL path it was found on. Format: "Feature Name (Source: /pricing-page)".
2. If you cannot find a source URL for a feature or pricing detail, DO NOT list it.
3. Include a "scanned_at" field with the current timestamp in ISO format.
4. Never invent features, pricing, or flaws that are not explicitly mentioned in the content.`;

    const raw = await callGroq([{ role: 'user', content: analysisPrompt }], 2048);
    if (raw.startsWith('__ERR__')) return NextResponse.json({ error: 'AI provider returned nothing.' }, { status: 502 });

    let analysis: any = {};
    const m = raw.replace(/```json/gi, '').replace(/```/g, '');
    const objMatch = m.match(/\{[\s\S]*\}/);
    if (objMatch) { try { analysis = JSON.parse(objMatch[0]); } catch (e) {} }
    
    // 🔥 TRUST SWEEP: Add timestamp if AI forgot
    if (!analysis.scanned_at) {
      analysis.scanned_at = new Date().toISOString();
    }
    
    // 🔥 FAIL-SAFE: If parsing failed, return graceful error
    if (!analysis.pricing_summary) {
      analysis = { 
        pricing_summary: 'Not publicly available', 
        core_features: [], 
        fatal_flaws: [], 
        kill_shot: 'Analysis failed to parse. Try refreshing.',
        scanned_at: new Date().toISOString()
      };
    }

    await supabaseAdmin.from('competitors').update({ 
      analysis, 
      status: 'completed',
      updated_at: new Date().toISOString()
    }).eq('url', url).eq('user_id', userId);
    
    return NextResponse.json({ success: true, analysis, cached: false });
  }

  return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
}