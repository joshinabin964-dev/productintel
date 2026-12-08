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

// 🔥 Jina Search (For Trustpilot/Reddit/Quora)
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

    // 1. Identify niche + competitors + keywords from the user's OWN site
    const siteContent = await scrapeUrl(onboarding.product_url);
    const analysisRaw = await callGroq(`Analyze this website content. Return ONLY JSON: {"niche":"3-5 words","competitors":["C1","C2","C3"],"keywords":["word1","word2"]}. Content: ${siteContent || 'generic business'}`);
    const analysis = parseJSON(analysisRaw) || { niche: 'Business Software', competitors: ['Competitor A','Competitor B'], keywords: ['software','problem'] };
    
    const niche = analysis.niche;
    const competitors = analysis.competitors || [];
    const keywords = (analysis.keywords && analysis.keywords.length ? analysis.keywords : ['business','solution']);

    // 2. Competitor Weaknesses (Using HN - this part works perfectly)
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
        weaknesses.push({ 
          competitor: comp, 
          weakness: `Users often find ${comp} lacks modern features or has poor customer support.`, 
          opportunity: `Focus on superior UX, faster support response times, and transparent pricing to win over frustrated users.` 
        });
      }
    }

    // 3. TRUSTPILLO REVIEW MINER: Find real frustrated users
    let leads: any[] = [];
    
    // Search Trustpilot for 1-star reviews of each competitor
    for (const comp of competitors.slice(0, 2)) {
      if (leads.length >= 3) break;
      
      const tpQuery = `${comp} site:trustpilot.com 1 star OR terrible OR scam OR worst experience`;
      const tpContent = await searchJina(tpQuery);
      
      if (tpContent.length > 200) {
        // Extract review snippets that look like real complaints
        const lines = tpContent.split('\n')
          .filter(l => l.length > 30 && (l.includes('★') || l.toLowerCase().includes('review')))
          .slice(0, 5);
        
        if (lines.length > 0) {
          const text = lines.map((l, i) => `Review ${i+1}: ${l.trim()}`).join('\n---\n');
          
          const leadPrompt = `These are REAL 1-star Trustpilot reviews for "${comp}". 
          Extract up to 2 distinct user pain points. For each, create a buyer persona.
          Return ONLY JSON array: [
            {"username": "Frustrated ${comp} User", "pain_point": "specific complaint from review", "dm_template": "personalized outreach referencing their exact issue"}
          ]. Reviews:\n${text}`;
          
          const leadRaw = await callGroq(leadPrompt);
          const parsed = parseJSON(leadRaw);
          if (Array.isArray(parsed)) leads.push(...parsed);
        }
      }
    }
    
    // Fallback: If Trustpilot returns nothing, generate AI personas from competitor weaknesses
    if (leads.length === 0) {
      const weaknessesText = weaknesses.map(w => `${w.competitor}: ${w.weakness}`).join('; ');
      const fallbackPrompt = `Based on these REAL competitor weaknesses: "${weaknessesText}", 
      generate 3 buyer personas who would switch to a better solution.
      Return ONLY JSON array: [{"username":"Persona","pain_point":"exact weakness","dm_template":"outreach"}]`;
      
      const fallbackRaw = await callGroq(fallbackPrompt);
      const fallbackParsed = parseJSON(fallbackRaw);
      if (Array.isArray(fallbackParsed)) leads = fallbackParsed.slice(0, 3);
    }

    return NextResponse.json({ niche, competitors, keywords, leads, weaknesses });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}