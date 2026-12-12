import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

async function scrapeUrl(url: string) {
  try {
    const cleanUrl = url.startsWith('http') ? url : `https://${url}`;
    const res = await fetch(`https://r.jina.ai/${cleanUrl}`, { headers: { 'Accept': 'text/plain', 'X-Timeout': '10' } });
    if (!res.ok) return null;
    const text = await res.text();
    return (text && text.length > 50) ? text.substring(0, 2500) : null;
  } catch (e) { return null; }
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

// 🔥 ROBUST: pull the first JSON array out of any messy model output
function extractArray(text: string): any[] {
  const m = text.match(/\[[\s\S]*\]/);
  if (m) { try { const j = JSON.parse(m[0]); if (Array.isArray(j)) return j; } catch (e) {} }
  return [];
}

function cleanUrl(u: string) {
  let s = (u || '').trim().replace(/[)\]'"`.,]+$/g, '');
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s.replace(/^\/+/, '');
  return s;
}

export async function GET(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { data, error } = await supabaseAdmin
    .from('competitors').select('*').eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data || []);
}

export async function POST(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { action, url } = await request.json();

  if (action === 'add') {
    if (!url) return NextResponse.json({ error: 'No URL provided' }, { status: 400 });
    const clean = cleanUrl(url);
    const { data: existing } = await supabaseAdmin.from('competitors').select('url').eq('user_id', userId);
    if (existing?.some(e => e.url === clean)) return NextResponse.json({ success: true, message: 'Already tracked' });
    const { error } = await supabaseAdmin.from('competitors').insert({ user_id: userId, url: clean, status: 'pending' });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  }

  if (action === 'discover') {
    const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url').eq('user_id', userId).single();
    if (!onboarding?.product_url) return NextResponse.json({ error: 'Connect a product URL first.' }, { status: 400 });

    const userSite = await scrapeUrl(onboarding.product_url);
    const brand = onboarding.product_url.replace(/^https?:\/\//, '').split('/')[0];

    // 🔥 Works even if the page is thin/blank — model infers from the brand/domain
    const context = userSite
      ? `Here is the homepage content of a product:\n\n${userSite}`
      : `Here is a product whose website is: ${brand}`;

    const prompt = `You are a competitive intelligence analyst. ${context}

Identify the 3 most direct REAL competitors (existing companies) and return their official website domains.
Rules:
- Return ONLY well-known, real companies with valid public domains.
- Output ONLY a JSON array, no prose, no markdown:
[{"name":"Company","url":"https://domain.com"}]`;

    const raw = await callGroq([{ role: 'user', content: prompt }], 300);
    const candidates = extractArray(raw);

    const userHost = brand.split('/')[0];
    const toSave: any[] = [];
    const seen = new Set<string>();
    for (const c of candidates) {
      const cu = cleanUrl(c.url || '');
      if (!cu || cu.includes(userHost) || seen.has(cu)) continue;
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

  if (action === 'analyze' && url) {
    const content = await scrapeUrl(url);
    if (!content) return NextResponse.json({ error: 'Could not scrape this URL.' }, { status: 400 });
    const analysisPrompt = `You are a ruthless market analyst. Analyze this competitor website: ${url}\nContent:\n${content.substring(0, 2500)}\n\nOutput ONLY valid JSON:\n{"pricing_summary":"...","core_features":["..."],"fatal_flaws":["..."],"kill_shot":"..."}`;
    const raw = await callGroq([{ role: 'user', content: analysisPrompt }], 800);
    let analysis: any = {};
    const objMatch = raw.match(/\{[\s\S]*\}/);
    if (objMatch) { try { analysis = JSON.parse(objMatch[0]); } catch (e) {} }
    if (!analysis.pricing_summary) analysis = { pricing_summary: 'Not publicly available', core_features: [], fatal_flaws: [], kill_shot: 'Analysis failed to parse.' };
    await supabaseAdmin.from('competitors').update({ analysis, status: 'completed' }).eq('url', url).eq('user_id', userId);
    return NextResponse.json({ success: true, analysis });
  }

  return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
}