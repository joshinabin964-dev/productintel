import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

async function scrapeUrl(url: string) {
  try {
    const cleanUrl = url.startsWith('http') ? url : `https://${url}`;
    const res = await fetch(`https://r.jina.ai/${cleanUrl}`, { headers: { 'Accept': 'text/plain', 'X-Timeout': '10' } });
    if (!res.ok) return null;
    const text = await res.text();
    return (text && text.length > 50) ? text.substring(0, 3000) : null;
  } catch (e) { return null; }
}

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
    return arr.map((d: any) => `${d.title || ''}\n${d.content || d.description || ''}`.trim().substring(0, 1500)).filter(Boolean).join('\n\n---\n\n');
  } catch (e) { return ''; }
}

async function callGroq(messages: any[], model = 'openai/gpt-oss-120b', maxTokens = 300) {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, temperature: 0.3, max_tokens: maxTokens })
    });
    const data = await res.json();
    if (data.error) return `⚠️ AI Error: ${data.error.message}`;
    return data.choices?.[0]?.message?.content || '';
  } catch (e) { return '⚠️ Network error.'; }
}

// 🔥 NEW: Message Router — decides if a question is "general" or "business"
function classifyMessage(message: string): 'general' | 'business' {
  const lower = message.toLowerCase();

  // General-topic keywords (geography, math, coding, science, writing, general knowledge)
  const generalPatterns = [
    /\b(what is|who is|when did|where is|how does|how do|explain|define|describe|calculate|solve|write|code|program|python|javascript|java|c\+\+|rust|go|ruby|php|swift|kotlin)\b/i,
    /\b(area|capital|population|history|science|math|mathematics|physics|chemistry|biology|geography|country|city|continent|ocean|mountain|river|planet|star|galaxy|universe)\b/i,
    /\b(economics|economy|gdp|inflation|supply|demand|market (theory|structure)|game theory|nash|keynes|smith|marshall)\b/i,
    /\b(essay|poem|story|novel|book|author|literature|philosophy|psychology|sociology|political science)\b/i,
    /\b(translate|grammar|spelling|vocabulary|word meaning|synonym|antonym)\b/i,
    /\b(recipe|cooking|food|ingredient|nutrition|calorie|diet|exercise|workout|yoga|meditation)\b/i,
    /\b(movie|film|actor|actress|director|song|music|album|artist|band|concert|game|video game|sport|football|basketball|cricket|soccer|tennis)\b/i,
  ];

  // Business-topic keywords (only matters if user explicitly references their own business)
  const businessPatterns = [
    /\b(my (site|website|product|business|company|brand|app|store|shop|client|customer))\b/i,
    /\b(audit|seo|meta (description|tag)|h1|h2|alt (text|tag)|booking (button|calendar)|conversion (rate|funnel)|pricing (strategy|page)|competitor (analysis|spy|weakness))\b/i,
    /\b(pitch (email|deck|client)|proposal|quote|estimate|invoice|freelance|upwork|fiverr)\b/i,
    /\b(fix (my|the) (site|website|page|button|link|menu|form|checkout|cart))\b/i,
  ];

  const generalScore = generalPatterns.filter(p => p.test(lower)).length;
  const businessScore = businessPatterns.filter(p => p.test(lower)).length;

  // If general keywords strongly match AND business keywords don't, it's general
  if (generalScore >= 1 && businessScore === 0) return 'general';
  // If business keywords match, it's business
  if (businessScore >= 1) return 'business';
  // Default: business (our core use case)
  return 'business';
}

// 🔥 NEW: Detect if the critic leaked its internal review notes
function isCritiqueLeak(text: string): boolean {
  const leakPhrases = [
    'draft response', 'not acceptable', 'hallucinated content', 'contains hallucinated',
    'does not follow the prescribed', 'therefore not acceptable', 'review the following draft',
    'check for:', 'did the draft', 'if the draft is perfect', 'reply with exactly the word',
    'full corrected response', 'do not explain your corrections',
  ];
  const lower = text.toLowerCase();
  return leakPhrases.some(phrase => lower.includes(phrase));
}

// 🔥 FIXED: Critic now has a strict "no commentary" rule + leak detection backup
async function critiqueResponse(initialResponse: string, context: string): Promise<string> {
  const criticPrompt = `You are a silent rewriter. You will receive a DRAFT and CONTEXT.
  
  YOUR ONLY JOB: If the draft has ANY errors (hallucinations, missing citations, wrong format), output the FULL CORRECTED version. Do NOT explain. Do NOT review. Do NOT say "the draft contains". Just output the fixed text.
  
  If the draft is PERFECT, output EXACTLY: PASS
  
  CONTEXT:
  ${context.substring(0, 2000)}

  DRAFT:
  ${initialResponse}`;

  const result = await callGroq([{ role: 'user', content: criticPrompt }], 'openai/gpt-oss-120b', 2000);
  
  // If critic passed, use original
  if (result.trim() === 'PASS') return initialResponse;
  
  // 🔥 SAFETY: If critic leaked its notes, discard and use original
  if (isCritiqueLeak(result)) return initialResponse;
  
  return result;
}

async function fetchVisualData(userId: string, connectedUrl: string) {
  try {
    const { data: audit } = await supabaseAdmin.from('website_audits').select('audit_data').eq('user_id', userId).order('created_at', { ascending: false }).limit(1).single();
    const visionData = audit?.audit_data?.sections || {};
    const uiAnalysis = visionData['2_ui'] || 'No UI analysis available.';
    const mobileAnalysis = visionData['10_responsive'] || 'No mobile analysis available.';
    const desktopUrl = `https://image.thum.io/get/width/1024/crop/800/noanimate/${encodeURIComponent(connectedUrl)}`;
    const mobileUrl = `https://image.thum.io/get/width/375/crop/800/noanimate/${encodeURIComponent(connectedUrl)}`;
    return { uiAnalysis, mobileAnalysis, screenshots: { desktop: desktopUrl, mobile: mobileUrl } };
  } catch (e) { return null; }
}

async function runParallelAgents(message: string, connectedUrl: string, userId: string) {
  const needsVision = /mobile|desktop|design|ui|ux|look|screenshot|hero|layout/i.test(message);
  const needsSearch = /trend|latest|news|recent|2024|2025|competitor/i.test(message);
  const needsAudit = /audit|score|performance|speed|seo|lcp|cls/i.test(message);

  const activeAgents = [];
  if (needsVision && connectedUrl) activeAgents.push('Vision');
  if (needsSearch) activeAgents.push('Search');
  if (needsAudit && connectedUrl) activeAgents.push('Audit');

  if (activeAgents.length === 0) return { reports: {}, activeAgents: [] };

  const promises = [];
  if (needsVision && connectedUrl) promises.push(fetchVisualData(userId, connectedUrl));
  if (needsSearch) promises.push(jinaSearch(message));
  if (needsAudit && connectedUrl) promises.push(scrapeUrl(connectedUrl));

  const results = await Promise.all(promises);
  
  const reports: any = {};
  if (needsVision && connectedUrl) reports.vision = results[0];
  if (needsSearch) reports.search = results[needsVision ? 1 : 0];
  if (needsAudit && connectedUrl) reports.audit = results[activeAgents.length - 1];

  return { reports, activeAgents };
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

    const { data: profile } = await supabaseAdmin.from('profiles').select('credits').eq('id', userId).single();
    if (!profile || profile.credits < 1) return NextResponse.json({ error: 'Insufficient credits' }, { status: 402 });

    const simpleGreetings = ['hi', 'hello', 'hey', 'thanks', 'thank you', 'ok', 'yes', 'no', 'good morning', 'good night', 'how are you', 'how do you do', 'what can you do', 'hi there', 'hey there'];
    const isSimpleChat = simpleGreetings.includes(message.toLowerCase().trim()) || (message.length < 20 && !message.includes('?'));

    // 🔥 ROUTER: Classify message as general or business
    const messageLane = isSimpleChat ? 'general' : classifyMessage(message);

    let deepContext = "";
    let conversationSummary = "";
    let connectedUrl = "";

    // Only load business context if it's a business question
    if (messageLane === 'business' && !isSimpleChat) {
      const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url').eq('user_id', userId).single();
      if (onboarding?.product_url) connectedUrl = onboarding.product_url;

      const isLongConversation = history && history.length > 25;
      const [cacheResult, summaryResult] = await Promise.all([
        supabaseAdmin.from('market_intel_cache').select('*').eq('user_id', userId).single(),
        isLongConversation 
          ? callGroq([{ role: 'user', content: `Summarize this chat history concisely. Focus ONLY on: 1. User's main goal. 2. Current progress. 3. Pending steps. Keep it under 100 words.\n\n${history.slice(0, -4).map((msg: any) => `${msg.role.toUpperCase()}: ${msg.content}`).join('\n')}` }])
          : Promise.resolve('')
      ]);

      const cache = cacheResult.data;
      const isStale = !cache || (Date.now() - new Date(cache.updated_at).getTime() > 24 * 60 * 60 * 1000);
      let intelData: any = null;
      let siteContent: string | null = null;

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

      deepContext = `--- USER'S BUSINESS CONTEXT (SOURCE [[1]]) ---\n`;
      if (intelData?.niche) deepContext += `NICHE: ${intelData.niche}\n`;
      if (intelData?.competitors?.length) deepContext += `COMPETITORS: ${intelData.competitors.join(', ')}\n`;
      if (intelData?.weaknesses?.length) deepContext += `COMPETITOR WEAKNESSES: ${JSON.stringify(intelData.weaknesses)}\n`;
      if (siteContent) deepContext += `WEBSITE CONTENT:\n${siteContent}\n`;
      if (!intelData && !siteContent) deepContext += `No business data connected yet.\n`;
      deepContext += `--------------------------------------------------`;

      conversationSummary = summaryResult || '';
    }

    let currentSessionId = sessionId;
    if (!currentSessionId) {
      const { data: newSession } = await supabaseAdmin.from('chat_sessions').insert({ user_id: userId, title: message.substring(0, 50) }).select().single();
      currentSessionId = newSession.id;
    }
    
    await supabaseAdmin.from('profiles').update({ credits: profile.credits - 1 }).eq('id', userId);
    await supabaseAdmin.from('chat_messages').insert({ session_id: currentSessionId, role: 'user', content: fileName ? `[Uploaded: ${fileName}]\n${message}` : message });

    const stream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder();
        let finalResponseText = '';

        const sendStatus = (status: string, message: string) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ status, message })}\n\n`));
        };

        try {
          // 🔥 GENERAL LANE: Clean, direct answers. No business context. No critic.
          if (isSimpleChat || messageLane === 'general') {
            sendStatus('thinking', 'Thinking...');
            
            // For general factual questions, optionally do a live search for fresh facts
            const needsFreshFact = /\b(current|latest|today|this year|2025|2026|recent|now|right now)\b/i.test(message);
            let searchContext = '';
            if (needsFreshFact) {
              sendStatus('searching', 'Checking latest info...');
              const searchResult = await jinaSearch(message);
              if (searchResult) searchContext = `\n\nLATEST WEB INFO:\n${searchResult.substring(0, 2000)}`;
            }

            const systemPrompt = `You are ProductIntel AI, a knowledgeable and helpful universal assistant.
            
            RULES:
            - Answer directly and clearly. No fluff.
            - If you don't know something, say so honestly.
            - Use bullet points or short paragraphs for readability.
            - For math/calculations, show your work step by step.
            - Do NOT mention audits, websites, competitors, or business context unless the user explicitly asks about them.
            ${searchContext ? '- Use the LATEST WEB INFO above if it helps answer the question.' : ''}
            `;

            const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
              method: 'POST',
              headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ 
                model: 'openai/gpt-oss-120b', 
                messages: [
                  { role: 'system', content: systemPrompt },
                  ...(history || []).slice(-6).map((msg: any) => ({ role: msg.role === 'user' ? 'user' : 'assistant', content: msg.content || '' })),
                  { role: 'user', content: message }
                ], 
                temperature: 0.3, max_tokens: 1500, stream: true 
              })
            });
            if (!res.ok || !res.body) throw new Error('Failed to stream');
            const reader = res.body.getReader();
            const decoder = new TextDecoder();
            let buffer = '';
            const processLine = (line: string) => {
              if (!line.startsWith('data: ')) return;
              const dataStr = line.slice(6);
              if (dataStr === '[DONE]') return;
              try {
                const parsed = JSON.parse(dataStr);
                const content = parsed.choices?.[0]?.delta?.content || '';
                if (content) {
                  finalResponseText += content;
                  controller.enqueue(encoder.encode(`data: ${JSON.stringify({ token: content })}\n\n`));
                }
              } catch (e) {}
            };
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const parts = buffer.split('\n');
              buffer = parts.pop() || '';
              for (const line of parts) processLine(line);
            }
            if (buffer) processLine(buffer);
          } 
          // 🔥 BUSINESS LANE: Full pipeline with agents, verification, critic
          else {
            sendStatus('coordinating', 'Spawning specialized agents...');
            const { reports, activeAgents } = await runParallelAgents(message, connectedUrl, userId);
            
            let agentReportsText = "";
            if (activeAgents.length > 0) {
              agentReportsText = `\n--- SPECIALIZED AGENT REPORTS ---\n`;
              if (reports.vision) {
                agentReportsText += `[VISION AGENT]: UI Analysis: ${reports.vision.uiAnalysis}. Mobile Analysis: ${reports.vision.mobileAnalysis}. Desktop Screenshot: ${reports.vision.screenshots.desktop}. Mobile Screenshot: ${reports.vision.screenshots.mobile}\n`;
              }
              if (reports.search) {
                agentReportsText += `[SEARCH AGENT]: Live Web Data: ${reports.search.substring(0, 1500)}\n`;
              }
              if (reports.audit) {
                agentReportsText += `[AUDIT AGENT]: Raw Site Content: ${reports.audit.substring(0, 1500)}\n`;
              }
              agentReportsText += `---------------------------------\n`;
            }

            sendStatus('synthesizing', 'Synthesizing agent reports...');
            const systemPrompt = `You are ProductIntel AI, a highly precise universal assistant.

            CORE DIRECTIVES:
            1. TRUTH & GROUNDING: NEVER invent data. 
            2. STRICT CITATIONS: Use [[1]] for Business Context, [[2]] for Agent Reports.
            3. STRUCTURED THINKING: Use bold headings and bullet points.
            4. VERIFICATION PROTOCOL: Use "**Evidence:** ... **Conclusion:** ..." for claims.
            5. ACTION BUTTONS: Output JSON at the end for actions: {"actions": [{"label": "Label", "id": "search|audit|competitor"}]}
            6. VISUAL UNDERSTANDING: If Vision Agent provided screenshots, output JSON at the end: {"visuals": [{"type": "desktop", "url": "...", "caption": "Desktop View"}, {"type": "mobile", "url": "...", "caption": "Mobile View"}]}

            CONTEXT:
            ${deepContext}
            ${agentReportsText}
            CONVERSATION STATE TRACKER: ${conversationSummary || 'None'}`;

            const finalMessages = [{ role: 'system', content: systemPrompt }, { role: 'user', content: message }];

            const draftRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
              method: 'POST',
              headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ model: 'openai/gpt-oss-120b', messages: finalMessages, temperature: 0.3, max_tokens: 2000 })
            });
            const draftData = await draftRes.json();
            let initialDraft = draftData.choices?.[0]?.message?.content || '';

            sendStatus('verifying', 'Self-correcting & verifying facts...');
            finalResponseText = await critiqueResponse(initialDraft, `${deepContext}\n${agentReportsText}`);

            sendStatus('finalizing', 'Delivering verified response...');
            const words = finalResponseText.split(' ');
            for (let i = 0; i < words.length; i++) {
              const word = words[i] + (i < words.length - 1 ? ' ' : '');
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ token: word })}\n\n`));
              await new Promise(r => setTimeout(r, 10)); 
            }
          }

          supabaseAdmin.from('chat_messages').insert({ session_id: currentSessionId, role: 'assistant', content: finalResponseText, metadata: { isLive: messageLane === 'business', intent: messageLane === 'general' ? 'GENERAL' : 'COORDINATED', fileName: fileName || null } }).then(() => {}).catch(() => {});
          
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true, sessionId: currentSessionId })}\n\n`));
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