import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

// 🔥 Jina Reader (Scrapes specific URLs)
async function scrapeUrl(url: string) {
  try {
    // Ensure URL has protocol
    const cleanUrl = url.startsWith('http') ? url : `https://${url}`;
    console.log('🕸️ Scraping URL:', cleanUrl);
    
    const res = await fetch(`https://r.jina.ai/${cleanUrl}`, { 
      headers: { 'Accept': 'text/plain', 'X-Timeout': '10' } // 10s timeout
    });
    
    if (!res.ok) {
      console.error('Jina Reader HTTP Error:', res.status, cleanUrl);
      return null; // Return null to indicate failure
    }
    
    const text = await res.text();
    if (!text || text.length < 50) {
      console.warn('Jina Reader returned empty/short content for:', cleanUrl);
      return null;
    }
    
    return text.substring(0, 4000);
  } catch (e) { 
    console.error('Scrape Exception:', e); 
    return null; 
  }
}

// 🔥 Jina Search (Live Web Scan)
async function jinaSearch(query: string) {
  try {
    const res = await fetch(`https://s.jina.ai/${encodeURIComponent(query)}`, { 
      headers: { 'Accept': 'application/json' } 
    });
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
    if (data.error) {
      console.error('Groq API Error:', data.error);
      return `⚠️ AI Error: ${data.error.message}`;
    }
    return data.choices?.[0]?.message?.content || '';
  } catch (e) { 
    console.error('Groq Fetch Error:', e); 
    return '⚠️ Network error connecting to AI.'; 
  }
}

export async function POST(request: NextRequest) {
  try {
    const userId = request.headers.get('x-user-id');
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { message, history, projectId } = await request.json();
    if (!message) return NextResponse.json({ error: 'No message' }, { status: 400 });

    // 1. LOAD BUSINESS PROJECT MEMORY & CONNECTED URL
    let projectContext = "No active business project connected.";
    let connectedUrl = "";
    
    if (projectId) {
      const { data: project } = await supabaseAdmin.from('projects').select('*').eq('id', projectId).eq('user_id', userId).single();
      if (project) {
        projectContext = `BUSINESS: ${project.name} (${project.industry})\nURL: ${project.url}\nAUDIENCE: ${project.target_audience}`;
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
    console.log('🧭 INTENT:', intent);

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
        scanError = "No website URL found in your profile. Please connect a product first.";
      } else {
        const siteContent = await scrapeUrl(connectedUrl);
        if (siteContent) {
          toolData = `WEBSITE CONTENT (${connectedUrl}):\n${siteContent}`;
          usedLiveScan = true;
        } else {
          scanError = `Could not read ${connectedUrl}. It may be blocked, require login, or be offline. Try a different URL or ask a general question.`;
        }
      }
    }

    // 4. BUILD RESPONSE
    // If we have a scan error, return it directly instead of calling Groq with bad context
    if (scanError) {
      return NextResponse.json({ 
        response: `## ⚠️ SCAN FAILED\n\n${scanError}\n\n## 💡 WHAT TO DO\n\n1. Check if the URL is publicly accessible.\n2. Ensure it doesn't require a login.\n3. Try asking a general business question instead.`,
        usedLiveScan: false,
        intent,
        projectId 
      });
    }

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
    - Reference SPECIFIC elements from TOOL DATA (headlines, CTAs, copy).
    - If TOOL DATA is empty, say so in EVIDENCE section.
    - Be specific, not generic.
    
    CONTEXT: ${projectContext}
    TOOL DATA: ${toolData.substring(0, 3500) || 'NO TOOL DATA AVAILABLE'}`;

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
    console.error('CRITICAL ROUTE ERROR:', e);
    return NextResponse.json({ 
      response: `## ⚠️ SYSTEM ERROR\n\n${e.message}\n\nPlease try again or contact support.`,
      usedLiveScan: false 
    }, { status: 500 });
  }
}