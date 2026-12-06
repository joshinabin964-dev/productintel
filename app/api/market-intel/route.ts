import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

// 🔥 Jina Reader (Scrapes specific URLs, harder to block)
async function scrapeUrl(url: string) {
  try {
    const res = await fetch(`https://r.jina.ai/${url}`, {
      headers: { 'Accept': 'text/plain' }
    });
    if (!res.ok) return '';
    const text = await res.text();
    return text.substring(0, 4000); // Limit text to avoid token limits
  } catch (e) {
    console.error('Scrape Error:', e);
    return '';
  }
}

// 🔥 Groq Call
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
        temperature: 0.2,
        max_tokens: 800
      })
    });
    const data = await res.json();
    return data.choices?.[0]?.message?.content || '';
  } catch (e) {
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

    if (!onboarding?.product_url) {
      return NextResponse.json({ error: 'No product connected' }, { status: 404 });
    }

    // 1. Scrape user's site to find niche & competitors
    const siteContent = await scrapeUrl(onboarding.product_url);
    const analysisPrompt = `Analyze this website content and return ONLY JSON: {"niche": "3-5 words", "competitors": ["Competitor1", "Competitor2", "Competitor3"]}. Content: ${siteContent || 'Assume generic SaaS'}`;
    const analysisRaw = await callGroq(analysisPrompt);
    const analysis = parseJSON(analysisRaw) || { niche: 'SaaS Software', competitors: ['Notion', 'Trello', 'Asana'] };
    
    const niche = analysis.niche;
    const competitors = analysis.competitors;

    // 2. Scrape REAL G2 Reviews for those competitors
    let weaknesses = [];
    for (const comp of competitors.slice(0, 2)) {
      const g2Url = `https://www.g2.com/products/${comp.toLowerCase()}/reviews`;
      const g2Content = await scrapeUrl(g2Url);
      
      if (g2Content.length > 100) {
        const g2Prompt = `Extract the top 1 real user complaint from these G2 reviews for ${comp}. Return ONLY JSON: {"competitor": "${comp}", "weakness": "the main complaint", "opportunity": "how to fix it"}. Reviews: ${g2Content}`;
        const g2Raw = await callGroq(g2Prompt);
        const g2Result = parseJSON(g2Raw);
        if (g2Result) weaknesses.push(g2Result);
      }
    }

    // 3. Scrape REAL Reddit threads for leads
    const redditUrl = `https://www.reddit.com/search/?q=${encodeURIComponent(niche + ' problem OR hate OR alternative')}&type=link`;
    const redditContent = await scrapeUrl(redditUrl);
    
    let leads = [];
    if (redditContent.length > 100) {
      const redditPrompt = `Find 3 real users complaining in this Reddit search result about "${niche}". Return ONLY JSON array: [{"username": "u/...", "pain_point": "...", "dm_template": "..."}]. Content: ${redditContent}`;
      const redditRaw = await callGroq(redditPrompt);
      const parsedLeads = parseJSON(redditRaw);
      if (Array.isArray(parsedLeads)) leads = parsedLeads.slice(0, 3);
    }

    return NextResponse.json({ 
      niche, 
      competitors, 
      leads, 
      weaknesses,
      debug: { g2Scraped: weaknesses.length > 0, redditScraped: leads.length > 0 }
    });

  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}