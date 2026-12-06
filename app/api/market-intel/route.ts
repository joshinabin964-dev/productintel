import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

// Helper to fetch clean text from Jina Search
async function jinaSearch(query: string) {
  try {
    const res = await fetch(`https://s.jina.ai/${encodeURIComponent(query)}`, {
      headers: { 'Accept': 'application/json' }
    });
    const data = await res.json();
    return data.data?.content || '';
  } catch (e) {
    console.error('Jina Search Error:', e);
    return '';
  }
}

// Helper to call Groq
async function callGroq(prompt: string) {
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
      max_tokens: 1000
    })
  });
  const data = await res.json();
  return data.choices?.[0]?.message?.content || '';
}

export async function GET(request: NextRequest) {
  try {
    const userId = request.headers.get('x-user-id');
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    // 1. Get Product URL
    const { data: onboarding } = await supabaseAdmin
      .from('onboarding')
      .select('product_url')
      .eq('user_id', userId)
      .single();

    if (!onboarding?.product_url) {
      return NextResponse.json({ error: 'No product connected' }, { status: 404 });
    }

    // 2. Scrape the founder's site to find their niche and competitors
    const siteContent = await jinaSearch(onboarding.product_url);
    
    const analysisPrompt = `Analyze this website content and return ONLY a valid JSON object (no markdown):
    {
      "niche": "A 3-5 word description of what this product does (e.g., 'Project Management for Freelancers')",
      "competitors": ["Competitor 1", "Competitor 2", "Competitor 3"]
    }
    Content: ${siteContent.substring(0, 3000)}`;

    const analysisRaw = await callGroq(analysisPrompt);
    let niche = 'SaaS Software';
    let competitors = ['Notion', 'Trello', 'Asana'];
    
    try {
      const jsonMatch = analysisRaw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        niche = parsed.niche || niche;
        competitors = parsed.competitors || competitors;
      }
    } catch (e) { console.error('Analysis parse error', e); }

    // 3. Hunt for Reddit Leads (Real people complaining)
    const redditQuery = `site:reddit.com ${niche} "hate" OR "frustrated" OR "looking for alternative" OR "problem"`;
    const redditContent = await jinaSearch(redditQuery);
    
    const redditPrompt = `Based on this Reddit search result, find 3 real users who are complaining about a problem that "${niche}" solves. 
    Return ONLY a valid JSON array (no markdown):
    [
      { "username": "u/...", "pain_point": "What they are struggling with", "dm_template": "A short, friendly DM offering help (not a hard sell)" }
    ]
    Search Results: ${redditContent.substring(0, 2000)}`;

    const redditRaw = await callGroq(redditPrompt);
    let leads = [];
    try {
      const jsonMatch = redditRaw.match(/\[[\s\S]*\]/);
      if (jsonMatch) leads = JSON.parse(jsonMatch[0]);
    } catch (e) { console.error('Reddit parse error', e); }

    // 4. Auto-Spy on Competitors (Real 1-star reviews)
    const competitorQueries = competitors.slice(0, 2).map(c => `site:g2.com ${c} "1 star" OR "2 star" OR "worst"`);
    let weaknesses = [];
    
    for (const q of competitorQueries) {
      const g2Content = await jinaSearch(q);
      const g2Prompt = `Based on these negative reviews for a competitor in the "${niche}" space, what is the #1 thing users hate?
      Return ONLY valid JSON (no markdown):
      { "competitor": "Name", "weakness": "The main complaint", "opportunity": "How our product can fix this" }
      Reviews: ${g2Content.substring(0, 1500)}`;
      
      const g2Raw = await callGroq(g2Prompt);
      try {
        const jsonMatch = g2Raw.match(/\{[\s\S]*\}/);
        if (jsonMatch) weaknesses.push(JSON.parse(jsonMatch[0]));
      } catch (e) { console.error('G2 parse error', e); }
    }

    return NextResponse.json({ 
      niche, 
      competitors, 
      leads: leads.slice(0, 3), 
      weaknesses: weaknesses.slice(0, 3) 
    });

  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}