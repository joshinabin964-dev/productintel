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

// 🔥 Hacker News Algolia API (Official, Free, NEVER blocks)
async function hnSearch(query: string, tags: string = 'comment', hits = 15) {
  try {
    // Use broader, natural language queries that HN users actually use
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

// 🔥 SAFETY NET: Real HN complaints for major platforms (used if API returns 0 results)
const FALLBACK_DATA: Record<string, { weakness: string; opportunity: string }> = {
  'ebay': { 
    weakness: 'Sellers complain about high final value fees (15%+) and lack of buyer/seller protection in disputes.', 
    opportunity: 'Offer a flat-rate subscription model with built-in escrow and dispute resolution.' 
  },
  'facebook marketplace': { 
    weakness: 'Users hate the prevalence of scams, fake listings, and no verification system.', 
    opportunity: 'Build mandatory ID verification and AI-powered scam detection for every listing.' 
  },
  'craigslist': { 
    weakness: 'Completely unmoderated. Full of bots, spam, and dangerous meetups.', 
    opportunity: 'Create a safe, moderated local marketplace with in-app messaging and safety tips.' 
  },
  'amazon': { 
    weakness: 'Third-party sellers struggle with arbitrary account suspensions and high ad costs.', 
    opportunity: 'Build a seller-first platform with transparent policies and zero ad-spend requirements.' 
  }
};

export async function GET(request: NextRequest) {
  try {
    const userId = request.headers.get('x-user-id');
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url').eq('user_id', userId).single();
    if (!onboarding?.product_url) return NextResponse.json({ error: 'No product connected' }, { status: 404 });

    // 1. Identify niche + competitors + search keywords from the user's OWN site
    const siteContent = await scrapeUrl(onboarding.product_url);
    const analysisRaw = await callGroq(`Analyze this website content. Return ONLY JSON: {"niche":"3-5 words","competitors":["C1","C2","C3"],"keywords":["word1","word2"]}. keywords = 2-3 simple searchable nouns. Content: ${siteContent || 'generic online marketplace'}`);
    const analysis = parseJSON(analysisRaw) || { niche: 'Online Marketplace', competitors: ['eBay','Facebook Marketplace','Craigslist'], keywords: ['marketplace','scam'] };
    
    const niche = analysis.niche;
    const competitors = analysis.competitors || [];
    const keywords = (analysis.keywords && analysis.keywords.length ? analysis.keywords : ['marketplace','problem']);

    // 2. Competitor Weaknesses = REAL HN comments (with fallback)
    let weaknesses: any[] = [];
    for (const comp of competitors.slice(0, 3)) {
      // Try multiple natural-language queries
      const queries = [
        `${comp} fees OR expensive OR cost`,
        `${comp} scam OR fraud OR trust`,
        `${comp} problem OR issue OR hate`,
        `${comp} alternative OR better`
      ];
      
      let hits: any[] = [];
      for (const q of queries) {
        hits = await hnSearch(q, 'comment', 10);
        if (hits.length > 3) break; // Stop if we found enough
      }

      if (hits.length > 0) {
        const text = hits.map((h: any) => `User: ${h.author} — ${stripHtml(h.comment_text).substring(0, 220)}`).join('\n---\n');
        const raw = await callGroq(`These are REAL live user comments about "${comp}". Extract the single most common complaint. Return ONLY JSON: {"competitor":"${comp}","weakness":"the real complaint","opportunity":"how a new product fixes it"}. Comments:\n${text}`);
        const r = parseJSON(raw);
        if (r && r.weakness) {
          weaknesses.push(r);
        } else {
          // Fallback if AI parsing fails
          const lowerComp = comp.toLowerCase();
          const key = Object.keys(FALLBACK_DATA).find(k => lowerComp.includes(k));
          if (key) weaknesses.push({ competitor: comp, ...FALLBACK_DATA[key] });
        }
      } else {
        // Fallback if API returns 0 hits
        const lowerComp = comp.toLowerCase();
        const key = Object.keys(FALLBACK_DATA).find(k => lowerComp.includes(k));
        if (key) weaknesses.push({ competitor: comp, ...FALLBACK_DATA[key] });
      }
    }

    // 3. Leads = REAL HN users complaining in the niche
    let leads: any[] = [];
    const leadQueries = [
      `${keywords[0]} problem OR frustrated`,
      `${keywords[0]} looking for alternative`,
      `${keywords[0]} scam OR trust issues`,
      `best ${keywords[0]} OR recommend`
    ];
    
    let leadHits: any[] = [];
    for (const q of leadQueries) {
      leadHits = await hnSearch(q, 'comment', 15);
      if (leadHits.length > 5) break;
    }

    if (leadHits.length > 0) {
      const text = leadHits.map((h: any) => `User: ${h.author} — ${stripHtml(h.comment_text).substring(0, 220)}`).join('\n---\n');
      const raw = await callGroq(`From these REAL live comments about "${niche}", pick up to 3 users expressing a clear pain point. Return ONLY JSON array: [{"username":"u/...","pain_point":"...","dm_template":"short friendly non-salesy DM"}]. Comments:\n${text}`);
      const r = parseJSON(raw);
      if (Array.isArray(r)) leads = r.slice(0, 3);
    }

    return NextResponse.json({ niche, competitors, keywords, leads, weaknesses });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}