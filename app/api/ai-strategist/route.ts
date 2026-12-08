import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

// 🔥 Jina Reader (Scrapes specific URLs)
async function scrapeUrl(url: string) {
  try {
    const res = await fetch(`https://r.jina.ai/${url}`, { headers: { 'Accept': 'text/plain' } });
    if (!res.ok) return '';
    const text = await res.text();
    return text.substring(0, 4000); // Limit to avoid token overflow
  } catch (e) { console.error('Scrape Error:', e); return ''; }
}

// 🔥 Jina Search (Live Web Scan)
async function jinaSearch(query: string) {
  try {
    const res = await fetch(`https://s.jina.ai/${encodeURIComponent(query)}`, { headers: { 'Accept': 'application/json' } });
    if (!res.ok) return '';
    const data = await res.json();
    return data.data?.content || '';
  } catch (e) { return ''; }
}

// 🔥 Groq Call
async function callGroq(messages: any[], model = 'openai/gpt-oss-120b') {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, temperature: 0.3, max_tokens: 1500 })
    });
    const data = await res.json();
    return data.choices?.[0]?.message?.content || '';
  } catch (e) { console.error('Groq Error:', e); return ''; }
}

export async function POST(request: NextRequest) {
  try {
    const userId = request.headers.get('x-user-id');
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { message, history, projectId } = await request.json();
    if (!message) return NextResponse.json({ error: 'No message' }, { status: 400 });

    // 1. LOAD BUSINESS PROJECT MEMORY & CONNECTED URL
    let projectContext = "No active business project.";
    let connectedUrl = "";
    
    if (projectId) {
      const { data: project } = await supabaseAdmin.from('projects').select('*').eq('id', projectId).eq('user_id', userId).single();
      if (project) {
        projectContext = `BUSINESS NAME: ${project.name}\nINDUSTRY: ${project.industry}\nURL: ${project.url}\nTARGET AUDIENCE: ${project.target_audience}\nCOMPETITORS: ${project.competitors}\nOBJECTIVES: ${project.objectives}`;
        connectedUrl = project.url;
      }
    } else {
      const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url').eq('user_id', userId).single();
      if (onboarding?.product_url) {
        projectContext = `CONNECTED PRODUCT URL: ${onboarding.product_url}`;
        connectedUrl = onboarding.product_url;
      }
    }

    // 2. INTENT CLASSIFICATION
    const routerPrompt = `Classify the user's query into ONE intent:
    - MARKET_RESEARCH: Market size, trends, TAM/SAM/SOM, industry analysis.
    - COMPETITOR_ANALYSIS: Specific competitors, weaknesses, comparisons.
    - WEBSITE_AUDIT: SEO, technical issues, UX, design, content, conversion rate of THEIR site.
    - LIVE_SEARCH: Real-time news, recent complaints, current pricing, breaking trends.
    - GENERAL_BUSINESS: Strategy, planning, financial advice, idea validation.
    
    User Query: "${message}"
    Project Context: ${projectContext.substring(0, 500)}
    Reply ONLY with the intent keyword.`;

    const intent = (await callGroq([{ role: 'user', content: routerPrompt }])).trim().toUpperCase();
    console.log('🧭 ROUTED TO INTENT:', intent);

    // 3. EXECUTE SPECIALIZED AGENT / TOOL
    let toolData = "";
    let usedLiveScan = false;

    if (intent === 'LIVE_SEARCH' || intent === 'MARKET_RESEARCH') {
      const searchQuery = await callGroq([{ role: 'user', content: `Generate a precise Google search query to answer: "${message}". Include date filters. Return ONLY the query.` }]);
      toolData = await jinaSearch(searchQuery);
      usedLiveScan = true;
      console.log('🔍 LIVE SCAN:', searchQuery);
    } 
    else if (intent === 'COMPETITOR_ANALYSIS') {
      const intelRes = await fetch(`${request.nextUrl.origin}/api/market-intel`, { headers: { 'x-user-id': userId } });
      if (intelRes.ok) {
        const intel = await intelRes.json();
        toolData = `EXISTING MARKET INTELLIGENCE:\nNICHE: ${intel.niche}\nCOMPETITORS: ${JSON.stringify(intel.competitors)}\nWEAKNESSES: ${JSON.stringify(intel.weaknesses)}\nLEADS: ${JSON.stringify(intel.leads)}`;
      }
    }
    // 🔥 NEW: AUTO-SCRAPE CONNECTED URL FOR WEBSITE AUDITS
    else if (intent === 'WEBSITE_AUDIT' && connectedUrl) {
      console.log('🕸️ AUTO-SCRAPING CONNECTED URL:', connectedUrl);
      const siteContent = await scrapeUrl(connectedUrl);
      if (siteContent.length > 100) {
        toolData = `LIVE WEBSITE CONTENT FROM ${connectedUrl}:\n${siteContent}`;
        usedLiveScan = true; // Mark as live data since we fetched fresh content
      } else {
        toolData = `WARNING: Could not scrape content from ${connectedUrl}. Analyzing based on URL structure and project context only.`;
      }
    }

    // 4. SYNTHESIZE RESPONSE WITH SECTION 20 FRAMEWORK
    const systemPrompt = `You are the ProductIntel AI Strategist. You have access to Business Project Memory, Live Website Content, and Market Intelligence.
    
    MANDATORY RESPONSE FRAMEWORK (Section 20):
    You MUST structure EVERY analytical response using EXACTLY these markdown headers:
    ## 🧠 UNDERSTANDING
    ## 📊 EVIDENCE  
    ## 🔍 ANALYSIS
    ## 💥 IMPACT
    ## 🚀 OPPORTUNITY
    ## ⚠️ RISK
    ## ✅ RECOMMENDATION
    ## 🎯 PRIORITY
    ## 🛠️ IMPLEMENTATION
    ## 📏 MEASUREMENT
    
    RULES:
    - When analyzing the user's website, reference SPECIFIC elements from the scraped content (headlines, CTAs, copy).
    - NEVER give generic advice. Be specific to their actual site/business.
    - ALWAYS cite sources when using live data.
    
    PROJECT CONTEXT: ${projectContext}
    TOOL DATA: ${toolData.substring(0, 3500)}`;

    const finalMessages = [
      { role: 'system', content: systemPrompt },
      ...history.slice(-6),
      { role: 'user', content: message }
    ];

    const response = await callGroq(finalMessages);

    return NextResponse.json({ 
      response, 
      usedLiveScan, 
      intent,
      projectId 
    });

  } catch (e: any) {
    console.error('AI Strategist Route Error:', e);
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}