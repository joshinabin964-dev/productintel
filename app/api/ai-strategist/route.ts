import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

// 🔥 Jina Reader (Scrapes specific URLs)
async function scrapeUrl(url: string) {
  try {
    const cleanUrl = url.startsWith('http') ? url : `https://${url}`;
    console.log('🕸️ Scraping:', cleanUrl);
    
    const res = await fetch(`https://r.jina.ai/${cleanUrl}`, { 
      headers: { 'Accept': 'text/plain', 'X-Timeout': '10' } 
    });
    
    if (!res.ok) return null;
    const text = await res.text();
    return (text && text.length > 50) ? text.substring(0, 4000) : null;
  } catch (e) { console.error('Scrape Error:', e); return null; }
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
    if (data.error) return `⚠️ AI Error: ${data.error.message}`;
    return data.choices?.[0]?.message?.content || '';
  } catch (e) { return '⚠️ Network error.'; }
}

export async function POST(request: NextRequest) {
  try {
    const userId = request.headers.get('x-user-id');
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { message, history, projectId } = await request.json();
    if (!message) return NextResponse.json({ error: 'No message' }, { status: 400 });

    // 1. LOAD CONTEXT
    let projectContext = "No active business project.";
    let connectedUrl = "";
    
    if (projectId) {
      const { data: project } = await supabaseAdmin.from('projects').select('*').eq('id', projectId).eq('user_id', userId).single();
      if (project) {
        projectContext = `BUSINESS: ${project.name} (${project.industry})\nURL: ${project.url}`;
        connectedUrl = project.url;
      }
    } else {
      const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url').eq('user_id', userId).single();
      if (onboarding?.product_url) {
        projectContext = `CONNECTED PRODUCT: ${onboarding.product_url}`;
        connectedUrl = onboarding.product_url;
      }
    }

    // 2. INTENT CLASSIFICATION
    const routerPrompt = `Classify intent: MARKET_RESEARCH, COMPETITOR_ANALYSIS, WEBSITE_AUDIT, LIVE_SEARCH, GENERAL_BUSINESS.
    Query: "${message}"
    Context: ${projectContext}
    Reply ONLY keyword.`;
    const intent = (await callGroq([{ role: 'user', content: routerPrompt }])).trim().toUpperCase();

    // 3. EXECUTE TOOL
    let toolData = "";
    let usedLiveScan = false;
    let scanError = "";

    if (intent === 'LIVE_SEARCH' || intent === 'MARKET_RESEARCH') {
      const searchQuery = await callGroq([{ role: 'user', content: `Generate search query for: "${message}". Return ONLY query.` }]);
      toolData = await jinaSearch(searchQuery);
      usedLiveScan = true;
    } 
    else if (intent === 'COMPETITOR_ANALYSIS') {
      const intelRes = await fetch(`${request.nextUrl.origin}/api/market-intel`, { headers: { 'x-user-id': userId } });
      if (intelRes.ok) {
        const intel = await intelRes.json();
        toolData = `MARKET INTEL:\nNiche: ${intel.niche}\nCompetitors: ${intel.competitors?.join(', ')}\nWeaknesses: ${JSON.stringify(intel.weaknesses)}`;
      }
    }
    else if (intent === 'WEBSITE_AUDIT') {
      if (!connectedUrl) {
        scanError = "No website URL found. Please connect a product first.";
      } else {
        const siteContent = await scrapeUrl(connectedUrl);
        if (siteContent) {
          toolData = `WEBSITE CONTENT (${connectedUrl}):\n${siteContent}`;
          usedLiveScan = true;
        } else {
          scanError = `Could not read ${connectedUrl}. It may be blocked or require login.`;
        }
      }
    }

    // Handle scan errors gracefully
    if (scanError) {
      return NextResponse.json({ 
        response: `## ⚠️ SCAN FAILED\n\n${scanError}\n\n## 💡 NEXT STEPS\n\n1. Check if URL is public.\n2. Try a general business question.`,
        usedLiveScan: false, intent, projectId 
      });
    }

    // 4. SANITIZE HISTORY (FIXES THE CRASH)
    // Groq ONLY accepts {role, content}. We must strip 'intent', 'isLive', etc.
    const cleanHistory = (history || []).slice(-6).map((msg: any) => ({
      role: msg.role === 'user' ? 'user' : 'assistant',
      content: msg.content || ''
    }));

    const systemPrompt = `You are ProductIntel AI Strategist. Use Section 20 Framework for ALL responses.
    
    MANDATORY HEADERS:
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
    - Reference SPECIFIC elements from TOOL DATA.
    - If TOOL DATA is empty, state it in EVIDENCE.
    
    CONTEXT: ${projectContext}
    TOOL DATA: ${toolData.substring(0, 3500) || 'NO TOOL DATA AVAILABLE'}`;

    const finalMessages = [
      { role: 'system', content: systemPrompt },
      ...cleanHistory,
      { role: 'user', content: message }
    ];

    const response = await callGroq(finalMessages);

    return NextResponse.json({ response, usedLiveScan, intent, projectId });

  } catch (e: any) {
    console.error('CRITICAL ERROR:', e);
    return NextResponse.json({ 
      response: `## ⚠️ SYSTEM ERROR\n\n${e.message}`,
      usedLiveScan: false 
    }, { status: 500 });
  }
}