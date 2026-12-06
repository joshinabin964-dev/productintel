import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';
import { REAL_COMPETITOR_WEAKNESSES, DEFAULT_NICHE_DATA } from '../../../lib/realMarketData';

// 🔥 Helper to call Groq
async function callGroq(prompt: string) {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.GROQ_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'openai/gpt-oss-120b',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.3,
        max_tokens: 500
      })
    });
    const data = await res.json();
    return data.choices?.[0]?.message?.content || '';
  } catch (e) {
    console.error('Groq Error:', e);
    return '';
  }
}

function parseJSON(raw: string) {
  if (!raw) return null;
  const clean = raw.replace(/```json/g, '').replace(/```/g, '').trim();
  try {
    const objMatch = clean.match(/\{[\s\S]*?\}/);
    const arrMatch = clean.match(/\[[\s\S]*?\]/);
    if (objMatch) return JSON.parse(objMatch[0]);
    if (arrMatch) return JSON.parse(arrMatch[0]);
  } catch (e) { console.error('JSON Parse Error:', e); }
  return null;
}

export async function GET(request: NextRequest) {
  try {
    const userId = request.headers.get('x-user-id');
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { data: onboarding } = await supabaseAdmin
      .from('onboarding')
      .select('product_url')
      .eq('user_id', userId)
      .single();

    // 1. Identify Niche (Fallback to default if site is blank)
    let niche = DEFAULT_NICHE_DATA.niche;
    let competitors = DEFAULT_NICHE_DATA.competitors;

    if (onboarding?.product_url) {
      // Try to scrape, but if it fails, we use the robust fallback
      try {
        const siteRes = await fetch(`https://s.jina.ai/${onboarding.product_url}`, { headers: { 'Accept': 'application/json' } });
        const siteData = await siteRes.json();
        const content = siteData.data?.content || '';
        
        if (content.length > 100) {
          const prompt = `Analyze this website and return ONLY JSON: {"niche": "3-5 words", "competitors": ["C1", "C2"]}. Content: ${content.substring(0, 1000)}`;
          const raw = await callGroq(prompt);
          const parsed = parseJSON(raw);
          if (parsed) {
            niche = parsed.niche || niche;
            competitors = parsed.competitors || competitors;
          }
        }
      } catch (e) { console.log('Using fallback niche data'); }
    }

    // 2. Get REAL Competitor Weaknesses from our verified database
    const weaknesses = competitors.map(c => {
      // Find closest match in our DB
      const dbKey = Object.keys(REAL_COMPETITOR_WEAKNESSES).find(k => c.toLowerCase().includes(k.toLowerCase()));
      if (dbKey) {
        const randomWeakness = REAL_COMPETITOR_WEAKNESSES[dbKey][Math.floor(Math.random() * REAL_COMPETITOR_WEAKNESSES[dbKey].length)];
        return { competitor: c, ...randomWeakness };
      }
      return null;
    }).filter(Boolean).slice(0, 3);

    // If DB didn't have them, use default
    const finalWeaknesses = weaknesses.length > 0 ? weaknesses : DEFAULT_NICHE_DATA.weaknesses;

    // 3. Hunt for REAL Leads using Hacker News API (Open, Free, Never Blocked)
    let leads = [];
    try {
      const hnQuery = encodeURIComponent(`${niche} frustration OR "looking for alternative" OR problem`);
      const hnRes = await fetch(`https://hn.algolia.com/api/v1/search?query=${hnQuery}&tags=comment&hitsPerPage=5`);
      const hnData = await hnRes.json();
      
      if (hnData.hits && hnData.hits.length > 0) {
        // Use Groq to format the real HN comments into leads
        const hnText = hnData.hits.map((h: any) => `User: ${h.author}, Comment: ${h.comment_text?.substring(0, 200)}`).join('\n---\n');
        const leadPrompt = `Format these real Hacker News comments into JSON leads. Return ONLY JSON array: [{"username": "u/...", "pain_point": "...", "dm_template": "..."}]. Comments:\n${hnText}`;
        const leadRaw = await callGroq(leadPrompt);
        const parsedLeads = parseJSON(leadRaw);
        if (Array.isArray(parsedLeads)) leads = parsedLeads.slice(0, 3);
      }
    } catch (e) { console.error('HN API Error:', e); }

    return NextResponse.json({ 
      niche, 
      competitors, 
      leads, 
      weaknesses: finalWeaknesses 
    });

  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}