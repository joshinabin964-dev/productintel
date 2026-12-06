import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

// 🔥 Jina Reader (Keep for main site analysis)
async function scrapeUrl(url: string) {
  try {
    const res = await fetch(`https://r.jina.ai/${url}`, {
      headers: { 'Accept': 'text/plain' }
    });
    if (!res.ok) return '';
    const text = await res.text();
    return text.substring(0, 4000);
  } catch (e) {
    console.error('Scrape Error:', e);
    return '';
  }
}

// 🔥 Jina Search (New: More resilient for finding reviews)
async function searchJina(query: string) {
  try {
    const res = await fetch(`https://s.jina.ai/${encodeURIComponent(query)}`, {
      headers: { 'Accept': 'application/json' }
    });
    if (!res.ok) return '';
    const data = await res.json();
    return data.data?.content || '';
  } catch (e) {
    console.error('Search Error:', e);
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

    // 2. Find REAL Competitor Weaknesses (Using Jina Search - harder to block)
    let weaknesses = [];
    for (const comp of competitors.slice(0, 3)) {
      // Search for reviews across multiple sites
      const searchQuery = `${comp} site:trustpilot.com OR site:g2.com OR site:reddit.com reviews complaints problems`;
      const content = await searchJina(searchQuery);
      
      if (content.length > 100) {
        const prompt = `Based on these search results for ${comp}, identify the #1 real user complaint. Return ONLY JSON: {"competitor": "${comp}", "weakness": "the main complaint", "opportunity": "how to fix it"}. Results: ${content.substring(0, 2000)}`;
        const raw = await callGroq(prompt);
        const result = parseJSON(raw);
        if (result) weaknesses.push(result);
      }
    }

    // 3. Hunt for REAL Leads using Hacker News API (Official, Free, Never Blocked)
    let leads = [];
    try {
      const hnQuery = encodeURIComponent(niche + ' problem OR frustration OR alternative');
      const hnRes = await fetch(`https://hn.algolia.com/api/v1/search?query=${hnQuery}&tags=comment&hitsPerPage=10`);
      const hnData = await hnRes.json();
      
      if (hnData.hits && hnData.hits.length > 0) {
        // Clean HTML tags from comments
        const hnText = hnData.hits
          .map((h: any) => `User: ${h.author}, Comment: ${h.comment_text?.replace(/<[^>]*>/g, '').substring(0, 200)}`)
          .join('\n---\n');

        const leadPrompt = `Analyze these real Hacker News comments about "${niche}". Find up to 3 users expressing a clear pain point.
        Return ONLY JSON array: [{"username": "u/...", "pain_point": "summary", "dm_template": "short friendly DM"}].
        Comments:\n${hnText}`;

        const leadRaw = await callGroq(leadPrompt);
        const parsedLeads = parseJSON(leadRaw);
        if (Array.isArray(parsedLeads)) leads = parsedLeads.slice(0, 3);
      }
    } catch (e) { console.error('HN API Error:', e); }

    return NextResponse.json({ 
      niche, 
      competitors, 
      leads, 
      weaknesses
    });

  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}