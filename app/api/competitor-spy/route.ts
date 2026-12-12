import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

async function scrapeUrl(url: string) {
  try {
    const cleanUrl = url.startsWith('http') ? url : `https://${url}`;
    const res = await fetch(`https://r.jina.ai/${cleanUrl}`, { headers: { 'Accept': 'text/plain', 'X-Timeout': '10' } });
    if (!res.ok) return null;
    const text = await res.text();
    return (text && text.length > 50) ? text.substring(0, 2000) : null;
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

  // --- ACTION: discover (1 Groq call + validations) ---
  if (action === 'discover') {
    const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url').eq('user_id', userId).single();
    if (!onboarding?.product_url) return NextResponse.json({ error: 'Connect a product URL first.' }, { status: 400 });
    const userSite = await scrapeUrl(onboarding.product_url);
    if (!userSite) return NextResponse.json({ error: 'Could not read your website. Is it live?' }, { status: 400 });

    const prompt = `You are a competitive intelligence analyst. Here is the homepage content of a product:\n\n${userSite}\n\nIdentify the 3 most direct REAL competitors (existing companies) and return their official website domains.\nOutput ONLY valid JSON, no markdown:\n[{"name":"Company","url":"https://domain.com"}]`;
    let raw = await callGroq([{ role: 'user', content: prompt }], 300);
    let candidates: any[] = [];
    try { candidates = JSON.parse(raw.replace(/```json/g, '').replace(/```/g, '').trim()); } catch (e) { candidates = []; }
    if (!Array.isArray(candidates)) candidates = [];

    const userHost = onboarding.product_url.replace(/^https?:\/\//, '').split('/')[0];
    const valid: any[] = [];
    for (const c of candidates) {
      const cu = cleanUrl(c.url || '');
      if (!cu || cu.includes(userHost)) continue;
      const probe = await scrapeUrl(cu);           // validate the domain is real & live
      if (probe) valid.push({ user_id: userId, url: cu, name: c.name || null, status: 'pending' });
      if (valid.length >= 3) break;
    }

    if (valid.length > 0) {
      const { error } = await supabaseAdmin.from('competitors').insert(valid);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ success: true, found: valid.length });
  }

  // --- ACTION: analyze (deep dive, 1 Groq call) ---
  if (action === 'analyze' && url) {
    const content = await scrapeUrl(url);
    if (!content) return NextResponse.json({ error: 'Could not scrape this URL.' }, { status: 400 });
    const analysisPrompt = `You are a ruthless market analyst. Analyze this competitor website: ${url}\nContent:\n${content.substring(0, 2500)}\n\nOutput ONLY valid JSON:\n{"pricing_summary":"...","core_features":["..."],"fatal_flaws":["..."],"kill_shot":"..."}`;
    let analysis = await callGroq([{ role: 'user', content: analysisPrompt }], 800);
    try { analysis = JSON.parse(analysis.replace(/```json/g, '').replace(/```/g, '').trim()); } catch (e) { analysis = { pricing_summary: 'Not available', core_features: [], fatal_flaws: [], kill_shot: 'Analysis failed.' }; }
    await supabaseAdmin.from('competitors').update({ analysis, status: 'completed' }).eq('url', url).eq('user_id', userId);
    return NextResponse.json({ success: true, analysis });
  }

  return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
}