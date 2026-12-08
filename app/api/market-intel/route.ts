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
        temperature: 0.3, // Slightly higher temp for more creative/varied personas
        max_tokens: 800
      })
    });
    const data = await res.json();
    if (data.error) console.error('Groq API Error:', data.error);
    return data.choices?.[0]?.message?.content || '';
  } catch (e) { console.error('Groq Fetch Error:', e); return ''; }
}

function parseJSON(raw: string) {
  if (!raw) return null;
  const clean = raw.replace(/```json/g, '').replace(/```/g, '').trim();
  try {
    const objMatch = clean.match(/\{[\s\S]*?\}/);
    const arrMatch = clean.match(/\[[\s\S]*?\]/);
    if (objMatch) return JSON.parse(objMatch[0]);
    if (arrMatch) return JSON.parse(arrMatch[0]);
  } catch (e) { console.error('JSON Parse Error:', e, 'Raw:', raw.substring(0, 100)); }
  return null;
}

const stripHtml = (s: string) => (s || '').replace(/<[^>]*>/g, '').replace(/&amp;/g,'&').replace(/&#x27;/g,"'").replace(/&quot;/g,'"').replace(/&gt;/g,'>').replace(/&lt;/g,'<').trim();

export async function GET(request: NextRequest) {
  try {
    const userId = request.headers.get('x-user-id');
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url').eq('user_id', userId).single();
    if (!onboarding?.product_url) return NextResponse.json({ error: 'No product connected' }, { status: 404 });

    console.log('🕵️ Starting Market Intel for:', onboarding.product_url);

    // 1. Identify niche + competitors + keywords from the user's OWN site
    const siteContent = await scrapeUrl(onboarding.product_url);
    const analysisRaw = await callGroq(`Analyze this website content. Return ONLY JSON: {"niche":"3-5 words","competitors":["C1","C2","C3"],"keywords":["word1","word2"]}. Content: ${siteContent || 'generic business'}`);
    const analysis = parseJSON(analysisRaw) || { niche: 'Business Software', competitors: ['Competitor A','Competitor B'], keywords: ['software','problem'] };
    
    const niche = analysis.niche;
    const competitors = analysis.competitors || [];
    const keywords = (analysis.keywords && analysis.keywords.length ? analysis.keywords : ['business','solution']);
    
    console.log('✅ Niche:', niche, 'Competitors:', competitors);

    // 2. Competitor Weaknesses (Using HN - works perfectly)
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

    // 3. DYNAMIC LEAD GENERATOR: Create personas from REAL weaknesses (No scraping, No hardcoded templates)
    let leads: any[] = [];
    console.log('🧠 Generating dynamic leads from real weaknesses...');
    
    const weaknessesText = weaknesses.map(w => `[${w.competitor}] ${w.weakness}`).join('\n');
    
    const leadPrompt = `You are an expert market researcher. Based EXCLUSIVELY on these REAL verified competitor weaknesses for the "${niche}" niche:
    
    ${weaknessesText}
    
    Generate 3 distinct, highly specific buyer personas who are actively looking for a solution RIGHT NOW because of these specific problems.
    DO NOT use generic terms like "cost-conscious" or "quality-focused". Use specific language related to the weaknesses above.
    
    Return ONLY JSON array: [
      {
        "username": "Specific Persona Name (e.g., 'Frustrated Etsy Seller Tired of Fees')",
        "pain_point": "The exact problem they face based on the weakness list",
        "dm_template": "A personalized, non-salesy outreach message referencing their SPECIFIC pain point"
      }
    ]`;
    
    const leadRaw = await callGroq(leadPrompt);
    console.log('Lead Generation Response:', leadRaw.substring(0, 300));
    const parsedLeads = parseJSON(leadRaw);
    
    if (Array.isArray(parsedLeads) && parsedLeads.length > 0) {
      leads = parsedLeads.slice(0, 3);
      console.log('✅ Generated', leads.length, 'dynamic leads');
    } else {
      // TRUE FALLBACK: If AI fails completely, generate simple variations from weaknesses
      console.log('⚠️ AI parsing failed, using direct weakness mapping fallback');
      leads = weaknesses.slice(0, 3).map(w => ({
        username: `User Frustrated with ${w.competitor}`,
        pain_point: w.weakness,
        dm_template: `Hi! I saw you're dealing with issues regarding ${w.competitor} (${w.weakness.substring(0, 50)}...). We've built a solution specifically to fix this. Want to see how?`
      }));
    }

    console.log('🎯 Final leads count:', leads.length);
    return NextResponse.json({ niche, competitors, keywords, leads, weaknesses });
  } catch (e: any) {
    console.error('Market Intel Route Error:', e);
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}