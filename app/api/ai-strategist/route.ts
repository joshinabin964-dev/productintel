import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

// 🔥 Groq Call (Used for Routing & Final Synthesis)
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

// 🔥 Jina Live Web Search (For Real-Time Intelligence)
async function jinaSearch(query: string) {
  try {
    const res = await fetch(`https://s.jina.ai/${encodeURIComponent(query)}`, { headers: { 'Accept': 'application/json' } });
    if (!res.ok) return '';
    const data = await res.json();
    return data.data?.content || '';
  } catch (e) { return ''; }
}

export async function POST(request: NextRequest) {
  try {
    const userId = request.headers.get('x-user-id');
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { message, history, projectId } = await request.json();
    if (!message) return NextResponse.json({ error: 'No message' }, { status: 400 });

    // 1. LOAD BUSINESS PROJECT MEMORY (Section 18)
    let projectContext = "No active business project.";
    if (projectId) {
      const { data: project } = await supabaseAdmin.from('projects').select('*').eq('id', projectId).eq('user_id', userId).single();
      if (project) {
        projectContext = `BUSINESS NAME: ${project.name}\nINDUSTRY: ${project.industry}\nURL: ${project.url}\nTARGET AUDIENCE: ${project.target_audience}\nCOMPETITORS: ${project.competitors}\nOBJECTIVES: ${project.objectives}`;
      }
    } else {
      // Fallback to onboarding if no specific project selected
      const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url').eq('user_id', userId).single();
      if (onboarding?.product_url) projectContext = `CONNECTED PRODUCT URL: ${onboarding.product_url}`;
    }

    // 2. INTENT CLASSIFICATION & TOOL ROUTING (Section 13)
    const routerPrompt = `You are the ProductIntel Router Agent. Classify the user's query into ONE of these intents:
    - MARKET_RESEARCH: Asking about market size, trends, TAM/SAM/SOM, industry analysis.
    - COMPETITOR_ANALYSIS: Asking about specific competitors, weaknesses, comparisons.
    - WEBSITE_AUDIT: Asking about SEO, technical issues, UX, design, content.
    - LIVE_SEARCH: Asking for real-time news, recent complaints, current pricing, breaking trends.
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
      // Generate optimal search query
      const searchQuery = await callGroq([{ role: 'user', content: `Generate a precise Google search query to answer: "${message}". Include date filters if relevant. Return ONLY the query.` }]);
      toolData = await jinaSearch(searchQuery);
      usedLiveScan = true;
      console.log('🔍 LIVE SCAN EXECUTED:', searchQuery);
    } 
    else if (intent === 'COMPETITOR_ANALYSIS') {
      // Fetch existing Market Intel data
      const intelRes = await fetch(`${request.nextUrl.origin}/api/market-intel`, { headers: { 'x-user-id': userId } });
      if (intelRes.ok) {
        const intel = await intelRes.json();
        toolData = `EXISTING MARKET INTELLIGENCE:\nNICHE: ${intel.niche}\nCOMPETITORS: ${JSON.stringify(intel.competitors)}\nWEAKNESSES: ${JSON.stringify(intel.weaknesses)}\nLEADS: ${JSON.stringify(intel.leads)}`;
      }
    }
    // Note: WEBSITE_AUDIT and GENERAL_BUSINESS rely on projectContext + LLM knowledge for now

    // 4. SYNTHESIZE RESPONSE WITH SECTION 20 FRAMEWORK ENFORCEMENT
    const systemPrompt = `You are the ProductIntel AI Strategist. You have access to Business Project Memory and Live Web Data.
    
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
    - NEVER give generic advice. Be specific to the user's business context.
    - ALWAYS cite sources when using live data or project memory.
    - If you lack data, state it clearly in the EVIDENCE section.
    - Prioritize recommendations by Impact vs Effort.
    
    PROJECT CONTEXT: ${projectContext}
    TOOL DATA: ${toolData.substring(0, 3000)}`;

    const finalMessages = [
      { role: 'system', content: systemPrompt },
      ...history.slice(-6), // Keep last 6 messages for conversation memory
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