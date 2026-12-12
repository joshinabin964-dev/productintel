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

async function jinaSearch(query: string) {
  try {
    const res = await fetch(`https://s.jina.ai/${encodeURIComponent(query)}`, { headers: { 'Accept': 'application/json' } });
    if (!res.ok) return '';
    const data = await res.json();
    return data.data?.content || '';
  } catch (e) { return ''; }
}

async function callGroq(messages: any[]) {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'openai/gpt-oss-120b', messages, temperature: 0.7, max_tokens: 800 })
    });
    const data = await res.json();
    return data.choices?.[0]?.message?.content || '';
  } catch (e) { return ''; }
}

// 🔥 GET: Fetch saved competitors
export async function GET(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data, error } = await supabaseAdmin
    .from('competitors')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data || []);
}

// 🔥 POST: Discover Rivals OR Analyze a Specific Rival
export async function POST(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { action, url } = await request.json();

  // --- ACTION 1: DISCOVER RIVALS (Runs once) ---
  if (action === 'discover') {
    const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url').eq('user_id', userId).single();
    if (!onboarding?.product_url) return NextResponse.json({ error: 'Connect a product URL first.' }, { status: 400 });

    // 1. Scrape user site
    const userSite = await scrapeUrl(onboarding.product_url);
    if (!userSite) return NextResponse.json({ error: 'Could not read your website.' }, { status: 400 });

    // 2. Extract Niche
    const nichePrompt = `Based on this website content, what is the exact niche and 3 main keywords? Reply ONLY with a JSON array of 3 keywords. Content: ${userSite.substring(0, 1000)}`;
    let keywords = await callGroq([{ role: 'user', content: nichePrompt }]);
    try { keywords = JSON.parse(keywords.replace(/```json/g, '').replace(/```/g, '')); } catch (e) { keywords = ['software', 'tools', 'business']; }

    // 3. Search for rivals
    const searchResults = await jinaSearch(`best ${keywords[0]} tools alternatives`);
    
    // 4. Extract top 3 URLs from search results (Simple regex for demo)
    const urls = searchResults.match(/https?:\/\/[^\s"'<>]+/g) || [];
    const uniqueUrls = [...new Set(urls)].slice(0, 3).filter(u => !u.includes(onboarding.product_url));

    // 5. Save to DB
    const rivalsToSave = uniqueUrls.map(u => ({ user_id: userId, url: u, status: 'pending' }));
    if (rivalsToSave.length > 0) {
      await supabaseAdmin.from('competitors').insert(rivalsToSave);
    }

    return NextResponse.json({ success: true, count: rivalsToSave.length });
  }

  // --- ACTION 2: ANALYZE SPECIFIC RIVAL (Runs on click) ---
  if (action === 'analyze' && url) {
    const content = await scrapeUrl(url);
    if (!content) return NextResponse.json({ error: 'Could not scrape this URL.' }, { status: 400 });

    const analysisPrompt = `You are a ruthless market analyst. Analyze this competitor website: ${url}
    Content: ${content.substring(0, 2500)}
    
    Output ONLY valid JSON:
    {
      "pricing_summary": "How they charge",
      "core_features": ["Feature 1", "Feature 2"],
      "fatal_flaws": ["Weakness 1", "Weakness 2"],
      "kill_shot": "One specific strategy to beat them"
    }`;

    let analysis = await callGroq([{ role: 'user', content: analysisPrompt }]);
    try { analysis = JSON.parse(analysis.replace(/```json/g, '').replace(/```/g, '')); } catch (e) { analysis = { error: 'Failed to parse' }; }

    // Save analysis to DB
    await supabaseAdmin.from('competitors').update({ analysis, status: 'completed' }).eq('url', url).eq('user_id', userId);

    return NextResponse.json({ success: true, analysis });
  }

  return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
}