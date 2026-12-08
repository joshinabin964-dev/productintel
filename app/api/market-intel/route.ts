import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

// 🔥 Jina Reader (Scrapes the user's OWN site)
async function scrapeUrl(url: string) {
  try {
    const res = await fetch(`https://r.jina.ai/${url}`, { headers: { 'Accept': 'text/plain' } });
    if (!res.ok) return '';
    const text = await res.text();
    return text.substring(0, 4000);
  } catch (e) { console.error('Scrape Error:', e); return ''; }
}

// 🔥 Jina Search (Universal search for Trustpilot/Reddit/Quora)
async function searchJina(query: string) {
  try {
    const res = await fetch(`https://s.jina.ai/${encodeURIComponent(query)}`, { headers: { 'Accept': 'application/json' } });
    if (!res.ok) return '';
    const data = await res.json();
    return data.data?.content || '';
  } catch (e) { console.error('Jina Search Error:', e); return ''; }
}

// 🔥 Hacker News Algolia API (Official, Free, NEVER blocks)
async function hnSearch(query: string, tags: string = 'comment', hits = 15) {
  try {
    const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&tags=${tags}&hitsPerPage=${hits}`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();
    return data.hits || [];
  } catch (e) { console.error('HN Error:', e); return []; }
}

// 🔥 Groq Call
async function callGroq(prompt: string) {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'openai/gpt-oss-120b',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.2, max_tokens: 800
      })
    });
    const data = await res.json();
    return data.choices?.[0]?.message?.content || '';
  } catch (e) { return ''; }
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

const stripHtml = (s: string) => (s || '').replace(/<[^>]*>/g, '').replace(/&amp;/g,'&').replace(/&#x27;/g,"'").replace(/&quot;/g,'"').replace(/&gt;/g,'>').replace(/&lt;/g,'<').trim();

export async function GET(request: NextRequest) {
  try {
    const userId = request.headers.get('x-user-id');
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url').eq('user_id', userId).single();
    if (!onboarding?.product_url) return NextResponse.json({ error: 'No product connected' }, { status: 404 });

    // 1. Identify niche + competitors + search keywords from the user's OWN site
    const siteContent = await scrapeUrl(onboarding.product_url);
    const analysisRaw = await callGroq(`Analyze this website content. Return ONLY JSON: {"niche":"3-5 words","competitors":["C1","C2","C3"],"keywords":["word1","word2"]}. keywords = 2-3 simple searchable nouns. Content: ${siteContent || 'generic business'}`);
    const analysis = parseJSON(analysisRaw) || { niche: 'Business Software', competitors: ['Competitor A','Competitor B'], keywords: ['software','problem'] };
    
    const niche = analysis.niche;
    const competitors = analysis.competitors || [];
    const keywords = (analysis.keywords && analysis.keywords.length ? analysis.keywords : ['business','solution']);

    // 2. Competitor Weaknesses (Universal - works for any competitor type)
    let weaknesses: any[] = [];
    for (const comp of competitors.slice(0, 3)) {
      const queries = [`${comp} fees OR expensive`, `${comp} scam OR fraud`, `${comp} problem OR hate`, `${comp} alternative`];
      let hits: any[] = [];
      for (const q of queries) {
        hits = await hnSearch(q, 'comment', 10);
        if (hits.length > 3) break;
      }

      if (hits.length > 0) {
        const text = hits.map((h: any) => `User: ${h.author} — ${stripHtml(h.comment_text).substring(0, 220)}`).join('\n---\n');
        const raw = await callGroq(`Extract the #1 complaint about "${comp}". Return ONLY JSON: {"competitor":"${comp}","weakness":"complaint","opportunity":"fix"}. Comments:\n${text}`);
        const r = parseJSON(raw);
        if (r && r.weakness) weaknesses.push(r);
      } else {
        // Universal fallback if no HN data
        weaknesses.push({ 
          competitor: comp, 
          weakness: `Users often find ${comp} lacks modern features or has poor customer support.`, 
          opportunity: `Focus on superior UX, faster support response times, and transparent pricing to win over frustrated users.` 
        });
      }
    }

    // 3. UNIVERSAL LEAD HUNTER: Works for ANY website type
    let leads: any[] = [];

    // Step 1: AI determines best sources for THIS specific niche
    const strategyRaw = await callGroq(`Based on niche "${niche}" and keywords ${JSON.stringify(keywords)}, pick BEST 2 sources for demand signals. 
    Return ONLY JSON: {"sources": ["source1", "source2"], "queries": ["query1", "query2"]}. 
    Sources: "hackernews", "trustpilot", "reddit", "quora". Queries must be natural language.`);
    const strategy = parseJSON(strategyRaw) || { 
      sources: ['hackernews', 'reddit'], 
      queries: [`${keywords[0]} problem`, `${keywords[0]} alternative`] 
    };

    // Step 2: Search each source dynamically
    for (const source of strategy.sources.slice(0, 2)) {
      for (const query of strategy.queries.slice(0, 2)) {
        if (leads.length >= 3) break;
        
        let results: any[] = [];
        
        if (source === 'hackernews') {
          results = await hnSearch(query, 'comment', 10);
        } else if (source === 'trustpilot') {
          const tpQuery = `${competitors[0] || keywords[0]} site:trustpilot.com 1 star OR terrible`;
          const tpContent = await searchJina(tpQuery);
          if (tpContent.length > 100) {
            const lines = tpContent.split('\n').filter(l => l.includes('★') && l.length > 20).slice(0, 5);
            results = lines.map((l, i) => ({ author: `TP-User-${i}`, comment_text: l }));
          }
        } else if (source === 'reddit') {
          const redditQuery = `site:reddit.com ${query} OR "${niche}" frustrated`;
          const redditContent = await searchJina(redditQuery);
          if (redditContent.length > 100) {
            const lines = redditContent.split('\n').filter(l => l.includes('u/') && l.length > 30).slice(0, 5);
            results = lines.map((l, i) => ({ author: l.match(/u\/\w+/)?.[0] || `Reddit-User-${i}`, comment_text: l }));
          }
        } else if (source === 'quora') {
          const quoraQuery = `site:quora.com ${query} OR "how to" ${keywords[0]}`;
          const quoraContent = await searchJina(quoraQuery);
          if (quoraContent.length > 100) {
            const lines = quoraContent.split('\n').filter(l => l.includes('?') && l.length > 20).slice(0, 5);
            results = lines.map((l, i) => ({ author: `Quora-User-${i}`, comment_text: l }));
          }
        }

        if (results.length > 0) {
          const text = results.map((r: any) => `User: ${r.author} — ${stripHtml(r.comment_text).substring(0, 200)}`).join('\n---\n');
          const leadPrompt = `Extract up to 3 actionable insights from these signals about "${niche}". 
          Return ONLY JSON array: [{"username":"${source}-user","pain_point":"real problem","dm_template":"personalized outreach"}]. Signals:\n${text}`;
          
          const leadRaw = await callGroq(leadPrompt);
          const parsed = parseJSON(leadRaw);
          if (Array.isArray(parsed)) leads.push(...parsed);
        }
      }
      if (leads.length >= 3) break;
    }

    // Step 3: Final fallback - aggregate market demands if all sources fail
    if (leads.length === 0) {
      const fallbackPrompt = `Identify TOP 3 real market demands for "${niche}". 
      Return ONLY JSON array: [{"username":"Market Signal","pain_point":"unmet need","dm_template":"outreach template"}].`;
      const fallbackRaw = await callGroq(fallbackPrompt);
      const fallbackParsed = parseJSON(fallbackRaw);
      if (Array.isArray(fallbackParsed)) leads = fallbackParsed.slice(0, 3);
    }

    return NextResponse.json({ niche, competitors, keywords, leads, weaknesses });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}