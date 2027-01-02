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

// 🔥 FIXED ROUTER: default = GENERAL. Business only on explicit "my ..." or the toggle.
function classifyMessage(message: string): 'general' | 'business' {
  const lower = message.toLowerCase();

  // Business ONLY when user explicitly references THEIR OWN business/product/site
  const explicitBusiness = [
    /\bmy (site|website|product|business|company|brand|app|store|shop|client|customer|audit|report|plan|pitch|proposal)\b/i,
    /\bmy (website|site|url|link)\b/i,
    /\b(audit|seo|meta description|h1|h2|alt text|core web vitals|lcp|cls|conversion rate)\b.*\b(my|our|this site|our site)\b/i,
    /\b(my|our) (competitor|competitors)\b/i,
  ];
  if (explicitBusiness.some(p => p.test(lower))) return 'business';

  // Everything else is general (knowledge, books, math, coding, "their website", etc.)
  return 'general';
}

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

async function critiqueResponse(initialResponse: string, context: string): Promise<string> {
  const criticPrompt = `You are a silent rewriter. You will receive a DRAFT and CONTEXT.

  YOUR ONLY JOB: If the draft has ANY errors (hallucinations, missing citations, wrong format), output the FULL CORRECTED version. Do NOT explain. Do NOT review. Do NOT say "the draft contains". Just output the fixed text.

  If the draft is PERFECT, output EXACTLY: PASS

  CONTEXT:
  ${context.substring(0, 2000)}

  DRAFT:
  ${initialResponse}`;

  const result = await callGroq([{ role: 'user', content: criticPrompt }], 'openai/gpt-oss-120b', 2000);
  if (result.trim() === 'PASS') return initialResponse;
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
    const { message, history, sessionId, fileContent, fileName, modes } = await request.json();
    if (!message) return NextResponse.json({ error: 'No message' }, { status: 400 });

    const { data: profile } = await supabaseAdmin.from('profiles').select('credits').eq('id', userId).single();
    if (!profile || profile.credits < 1) return NextResponse.json({ error: 'Insufficient credits' }, { status: 402 });

    const simpleGreetings = ['hi', 'hello', 'hey', 'thanks', 'thank you', 'ok', 'yes', 'no', 'good morning', 'good night', 'how are you', 'how do you do', 'what can you do', 'hi there', 'hey there'];
    const isSimpleChat = simpleGreetings.includes(message.toLowerCase().trim()) || (message.length < 20 && !message.includes('?'));

    const userModes = modes || {};
    const forceLiveWeb = userModes.liveWeb === true;
    const forceDeepDive = userModes.deepDive === true;
    const forceUseMyData = userModes.useMyData === true;
    const forceThinkThrough = userModes.thinkThrough === true;

    // 🔥 LANE DECISION: general by default; business only on explicit "my ..." or the toggle
    const lane = isSimpleChat ? 'general' : (forceUseMyData || classifyMessage(message) === 'business' ? 'business' : 'general');
    const isGeneralLane = lane === 'general';

    let deepContext = "";
    let conversationSummary = "";
    let connectedUrl = "";

    // 🔥 Business context loads ONLY in business lane
    if (!isGeneralLane) {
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

      deepContext = `--- USER'S OWN BUSINESS CONTEXT (SOURCE [[1]]) — this is ONLY about the user's connected product ---\n`;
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
          if (isGeneralLane) {
            sendStatus('thinking', 'Thinking...');

            const needsFreshFact = forceLiveWeb || /\b(current|latest|today|yesterday|this week|this month|this year|2025|2026|2027|recent|now|right now|news|happening|breaking|update|updates|headlines)\b/i.test(message);

            let searchContext = '';
            if (needsFreshFact) {
              sendStatus('searching', 'Checking live sources...');
              const searchResult = await jinaSearch(message);
              if (searchResult && searchResult.trim().length > 80) {
                searchContext = `\n\nLIVE WEB DATA (fetched just now — trust this over your memory):\n${searchResult.substring(0, 2500)}`;
              }
            }

            const todayStr = new Date().toISOString().slice(0, 10);
            const thinkInstruction = forceThinkThrough ? '\n- Think step-by-step. Break the problem into clear parts before answering.' : '';

            const systemPrompt = `You are ProductIntel AI, a knowledgeable universal assistant. Today's date is ${todayStr}.

RULES:
- Answer directly and clearly. No fluff. Use bullet points or short paragraphs.
- For math/calculations, show your work step by step.
- This is a GENERAL question. Do NOT mention the user's website, audits, competitors, or any connected business context. Do NOT use [[1]]-style citations here.
- If the user asks for a link/URL/website of an external entity (a book, author, publisher, company, person), give the correct official URL if you are confident, otherwise say you cannot verify the exact URL. NEVER substitute the user's own connected website for an external entity's site.
${needsFreshFact
  ? (searchContext
      ? '- This is time-sensitive. Use ONLY the LIVE WEB DATA above for specific events/dates/numbers. If it does not cover something, say you could not verify it. Do NOT fill gaps from memory.'
      : '- This is time-sensitive but live search returned NO usable data. You MUST NOT invent news, events, dates, or headlines. Tell the user plainly you could not fetch live info right now and suggest retrying. Keep it short.')
  : '- For anything about current events or dates after 2025, if you lack live data, say so honestly. NEVER invent headlines, events, or statistics.'}${thinkInstruction}`;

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
                temperature: forceThinkThrough ? 0.5 : 0.3, max_tokens: 1500, stream: true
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
          } else {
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
            const thinkInstruction = forceThinkThrough ? '\n- Think step-by-step. Break the problem into clear parts before answering.' : '';

            const systemPrompt = `You are ProductIntel AI, a highly precise universal assistant.

            CORE DIRECTIVES:
            1. TRUTH & GROUNDING: NEVER invent data.
            2. STRICT CITATIONS: Use [[1]] for the USER'S OWN business context, [[2]] for Agent Reports.
            3. STRUCTURED THINKING: Use bold headings and bullet points.${thinkInstruction}
            4. VERIFICATION PROTOCOL: Use "**Evidence:** ... **Conclusion:** ..." for claims about the user's business.
            5. ACTION BUTTONS: Output JSON at the end for actions: {"actions": [{"label": "Label", "id": "search|audit|competitor"}]}
            6. VISUAL UNDERSTANDING: If Vision Agent provided screenshots, output JSON at the end: {"visuals": [{"type": "desktop", "url": "...", "caption": "Desktop View"}, {"type": "mobile", "url": "...", "caption": "Mobile View"}]}

            🔥 7. SCOPE GUARD (CRITICAL): The connected website in [[1]] belongs ONLY to the user's own business. NEVER use it to answer questions about external entities (books, authors, publishers, other companies, "their website", "the author's site"). If the question is about an external entity, answer from general knowledge or say you cannot verify — do NOT paste the user's connected URL.

            CONTEXT:
            ${deepContext}
            ${agentReportsText}
            CONVERSATION STATE TRACKER: ${conversationSummary || 'None'}`;

            const finalMessages = [{ role: 'system', content: systemPrompt }, { role: 'user', content: message }];

            const draftRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
              method: 'POST',
              headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ model: 'openai/gpt-oss-120b', messages: finalMessages, temperature: forceThinkThrough ? 0.5 : 0.3, max_tokens: 2000 })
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

          supabaseAdmin.from('chat_messages').insert({ session_id: currentSessionId, role: 'assistant', content: finalResponseText, metadata: { isLive: forceLiveWeb || forceDeepDive, intent: isGeneralLane ? 'GENERAL' : 'COORDINATED', fileName: fileName || null } }).then(() => {}).catch(() => {});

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