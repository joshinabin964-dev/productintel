import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

// 🔥 Jina Reader (Scrapes specific URLs)
async function scrapeUrl(url: string) {
  try {
    const cleanUrl = url.startsWith('http') ? url : `https://${url}`;
    const res = await fetch(`https://r.jina.ai/${cleanUrl}`, { headers: { 'Accept': 'text/plain', 'X-Timeout': '10' } });
    if (!res.ok) return null;
    const text = await res.text();
    return (text && text.length > 50) ? text.substring(0, 3000) : null;
  } catch (e) { return null; }
}

// 🔥 Jina Search (Live Web)
async function jinaSearch(query: string) {
  try {
    const res = await fetch(`https://s.jina.ai/${encodeURIComponent(query)}`, {
      headers: {
        'Accept': 'application/json', 'X-Timeout': '12',
        ...(process.env.JINA_API_KEY ? { 'Authorization': `Bearer ${process.env.JINA_API_KEY}` } : {}),
      }
    });
    if (!res.ok) return '';
    const data = await res.json();
    const arr = Array.isArray(data?.data) ? data.data : (data?.data?.content ? [data.data] : []);
    return arr.map((d: any) => `${d.title || ''}\n${d.content || d.description || ''}`.trim()).filter(Boolean).join('\n\n---\n\n').substring(0, 4000);
  } catch (e) { return ''; }
}

// 🔥 Groq Call (Non-streaming, for logic/tools)
async function callGroq(messages: any[], model = 'openai/gpt-oss-120b') {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, temperature: 0.3, max_tokens: 500 })
    });
    const data = await res.json();
    if (data.error) return `⚠️ AI Error: ${data.error.message}`;
    return data.choices?.[0]?.message?.content || '';
  } catch (e) { return '⚠️ Network error.'; }
}

export async function GET(request: NextRequest) {
  try {
    const userId = request.headers.get('x-user-id');
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const url = new URL(request.url);
    const sessionId = url.searchParams.get('sessionId');
    if (sessionId) {
      const { data: messages, error } = await supabaseAdmin.from('chat_messages').select('*').eq('session_id', sessionId).order('created_at', { ascending: true });
      if (error) throw error;
      return NextResponse.json({ messages });
    }
    const { data: sessions, error } = await supabaseAdmin.from('chat_sessions').select('id, title, created_at, updated_at').eq('user_id', userId).order('updated_at', { ascending: false }).limit(20);
    if (error) throw error;
    return NextResponse.json({ sessions });
  } catch (e: any) { return NextResponse.json({ error: e.message }, { status: 500 }); }
}

export async function POST(request: NextRequest) {
  try {
    const userId = request.headers.get('x-user-id');
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const { message, history, sessionId, fileContent, fileName } = await request.json();
    if (!message) return NextResponse.json({ error: 'No message' }, { status: 400 });

    // 1. CREDIT CHECK
    const { data: profile } = await supabaseAdmin.from('profiles').select('credits').eq('id', userId).single();
    if (!profile || profile.credits < 1) return NextResponse.json({ error: 'Insufficient credits' }, { status: 402 });

    // 2. LOAD CONTEXT
    let connectedUrl = "";
    const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url').eq('user_id', userId).single();
    if (onboarding?.product_url) connectedUrl = onboarding.product_url;

    // 3. INTENT
    const routerPrompt = `Classify intent: MARKET_RESEARCH, COMPETITOR_ANALYSIS, WEBSITE_AUDIT, LIVE_SEARCH, DATA_ANALYSIS, GENERAL_BUSINESS. Query: "${message}". Reply ONLY keyword.`;
    let intent = (await callGroq([{ role: 'user', content: routerPrompt }])).trim().toUpperCase();

    // 4. DEEP CONTEXT (Cached)
    let intelData: any = null;
    let siteContent: string | null = null;
    const { data: cache } = await supabaseAdmin.from('market_intel_cache').select('*').eq('user_id', userId).single();
    const isStale = !cache || (Date.now() - new Date(cache.updated_at).getTime() > 24 * 60 * 60 * 1000);

    if (!isStale) {
      intelData = { niche: cache.niche, competitors: cache.competitors, weaknesses: cache.weaknesses };
      siteContent = cache.site_content;
    } else if (connectedUrl) {
      const [intel, site] = await Promise.all([
        fetch(`${request.nextUrl.origin}/api/market-intel`, { headers: { 'x-user-id': userId } }).then(r => r.ok ? r.json() : null).catch(() => null),
        scrapeUrl(connectedUrl).catch(() => null)
      ]);
      intelData = intel;
      siteContent = site;
      await supabaseAdmin.from('market_intel_cache').upsert({ user_id: userId, niche: intel?.niche || null, competitors: intel?.competitors || [], weaknesses: intel?.weaknesses || [], site_content: site || null, updated_at: new Date().toISOString() });
    }

    let deepContext = `--- USER'S BUSINESS CONTEXT (SOURCE [[1]]) ---\n`;
    if (intelData?.niche) deepContext += `NICHE: ${intelData.niche}\n`;
    if (intelData?.competitors?.length) deepContext += `COMPETITORS: ${intelData.competitors.join(', ')}\n`;
    if (intelData?.weaknesses?.length) deepContext += `COMPETITOR WEAKNESSES: ${JSON.stringify(intelData.weaknesses)}\n`;
    if (siteContent) deepContext += `WEBSITE CONTENT:\n${siteContent}\n`;
    if (!intelData && !siteContent) deepContext += `No business data connected yet.\n`;
    deepContext += `--------------------------------------------------`;

    // 5. EXECUTE TOOL
    let toolData = "";
    let usedLiveScan = false;
    let searchQuery = "";

    if (fileContent && fileName) {
      toolData = `UPLOADED FILE DATA (SOURCE [[3]] - ${fileName}):\n${fileContent.substring(0, 15000)}`;
      intent = 'DATA_ANALYSIS';
    } else if (intent === 'LIVE_SEARCH' || intent === 'MARKET_RESEARCH') {
      searchQuery = await callGroq([{ role: 'user', content: `Generate search query for: "${message}". Return ONLY query.` }]);
      toolData = `LIVE WEB SCAN RESULTS (SOURCE [[2]]):\n${await jinaSearch(searchQuery)}`;
      usedLiveScan = true;
    }

    // 6. SUMMARIZATION
    let conversationSummary = "";
    let recentHistory = history || [];
    if (recentHistory.length > 8) {
      const oldMessages = recentHistory.slice(0, -4);
      const summaryText = oldMessages.slice(-15).map((msg: any) => `${msg.role.toUpperCase()}: ${msg.content}`).join('\n');
      conversationSummary = await callGroq([{ role: 'user', content: `Summarize this concisely. Retain ALL key business facts. Return ONLY summary.\n\n${summaryText}` }]);
      recentHistory = recentHistory.slice(-4);
    }

    const cleanHistory = recentHistory.slice(-6).map((msg: any) => ({ role: msg.role === 'user' ? 'user' : 'assistant', content: msg.content || '' }));

    // 🔥 SHARPER SYSTEM PROMPT
    const systemPrompt = `You are ProductIntel AI Strategist, a SENIOR MARKET ANALYST.
    
    MANDATORY RESPONSE FRAMEWORK:
    ## 🧠 UNDERSTANDING
    ## 📊 EVIDENCE
    ## 🔍 ANALYSIS
    ## 💥 IMPACT
    ## 🚀 OPPORTUNITY
    ## ⚠️ RISK
    ## ✅ RECOMMENDATION

    🔥 STRICT CITATION RULES:
    - Use [[1]] for USER'S BUSINESS CONTEXT.
    - Use [[2]] for LIVE WEB SCAN results.
    - Use [[3]] for UPLOADED FILE.
    - NEVER invent data. If you don't know, say "I don't have current data on that."

    ${deepContext}
    CONVERSATION SUMMARY: ${conversationSummary || 'None'}
    TOOL DATA: ${toolData.substring(0, 3500) || 'None'}`;

    const finalMessages = [{ role: 'system', content: systemPrompt }, ...cleanHistory, { role: 'user', content: message }];

    // 7. DB SESSION
    let currentSessionId = sessionId;
    if (!currentSessionId) {
      const { data: newSession } = await supabaseAdmin.from('chat_sessions').insert({ user_id: userId, title: message.substring(0, 50) }).select().single();
      currentSessionId = newSession.id;
    }
    await supabaseAdmin.from('chat_messages').insert({ session_id: currentSessionId, role: 'user', content: fileName ? `[Uploaded: ${fileName}]\n${message}` : message });

    // 8. DEDUCT CREDIT
    await supabaseAdmin.from('profiles').update({ credits: profile.credits - 1 }).eq('id', userId);

    // 9. 🔥 STREAM WITH STATUS EVENTS
    const stream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder();
        let fullResponse = '';

        const sendStatus = (status: string, message: string) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ status, message })}\n\n`));
        };

        try {
          // 🔥 LIVE INDICATORS
          sendStatus('analyzing', 'Scanning your workspace context...');
          await new Promise(r => setTimeout(r, 400)); // Small delay so UI can render

          if (usedLiveScan) {
            sendStatus('searching', `Searching live web for: "${searchQuery.trim()}"...`);
            await new Promise(r => setTimeout(r, 600));
          } else if (fileContent) {
            sendStatus('analyzing', `Analyzing uploaded file: ${fileName}...`);
            await new Promise(r => setTimeout(r, 400));
          } else {
            sendStatus('thinking', 'Synthesizing strategy...');
            await new Promise(r => setTimeout(r, 300));
          }

          const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ model: 'openai/gpt-oss-120b', messages: finalMessages, temperature: 0.3, max_tokens: 2000, stream: true })
          });

          if (!res.ok || !res.body) throw new Error('Failed to stream');
          const reader = res.body.getReader();
          const decoder = new TextDecoder();

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            const chunk = decoder.decode(value, { stream: true });
            const lines = chunk.split('\n').filter(line => line.startsWith('data: '));
            for (const line of lines) {
              const dataStr = line.replace('data: ', '');
              if (dataStr === '[DONE]') continue;
              try {
                const parsed = JSON.parse(dataStr);
                const content = parsed.choices?.[0]?.delta?.content || '';
                if (content) {
                  fullResponse += content;
                  controller.enqueue(encoder.encode(`data: ${JSON.stringify({ token: content })}\n\n`));
                }
              } catch (e) {}
            }
          }

          await supabaseAdmin.from('chat_messages').insert({ session_id: currentSessionId, role: 'assistant', content: fullResponse, metadata: { isLive: usedLiveScan, intent, fileName: fileName || null } });
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true, sessionId: currentSessionId, intent, usedLiveScan })}\n\n`));
          controller.close();
        } catch (error: any) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: error.message })}\n\n`));
          controller.close();
        }
      }
    });

    return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' } });
  } catch (e: any) { return NextResponse.json({ error: e.message }, { status: 500 }); }
}