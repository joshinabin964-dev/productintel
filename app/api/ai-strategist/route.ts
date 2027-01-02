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
    return arr.map((d: any) => `${d.title || ''}\n${d.content || d.description || ''}`.trim()).filter(Boolean).join('\n\n---\n\n').substring(0, 4000);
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

// 🔥 NEW: The Silent Critic for Self-Correction
async function critiqueResponse(initialResponse: string, context: string) {
  const criticPrompt = `You are a strict Quality Assurance AI. Review the following DRAFT response against the provided CONTEXT.
  
  CHECK FOR:
  1. Hallucinations: Did the draft invent facts, numbers, or features not explicitly in the context?
  2. Citations: Did it use [[1]], [[2]], [[3]], or [[4]] correctly? If it makes a claim without a citation, it fails.
  3. Verification: Did it use the "**Evidence:** ... **Conclusion:** ..." format for business claims?
  
  RULES:
  - If the draft is PERFECT and follows all rules, reply with EXACTLY the word: "PASS"
  - If there are ANY errors, hallucinations, or missing citations, reply with the FULL CORRECTED response. Do not explain your corrections, just output the fixed text.

  CONTEXT:
  ${context.substring(0, 2000)}

  DRAFT RESPONSE:
  ${initialResponse}`;

  const result = await callGroq([{ role: 'user', content: criticPrompt }], 'openai/gpt-oss-120b', 2000);
  if (result.trim() === 'PASS') return initialResponse;
  return result; // Return the corrected version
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

    let deepContext = "";
    let toolData = "";
    let usedLiveScan = false;
    let conversationSummary = "";
    let needsSearch = false;
    let visualContext = ""; 

    if (!isSimpleChat) {
      let connectedUrl = "";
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

      if (connectedUrl) {
        const visuals = await fetchVisualData(userId, connectedUrl);
        if (visuals) {
          visualContext = `--- VISUAL & UI CONTEXT (SOURCE [[4]]) ---\n`;
          visualContext += `DESKTOP UI ANALYSIS: ${visuals.uiAnalysis}\n`;
          visualContext += `MOBILE UI ANALYSIS: ${visuals.mobileAnalysis}\n`;
          visualContext += `DESKTOP SCREENSHOT URL: ${visuals.screenshots.desktop}\n`;
          visualContext += `MOBILE SCREENSHOT URL: ${visuals.screenshots.mobile}\n`;
          visualContext += `--------------------------------------------------\n`;
        }
      }

      conversationSummary = summaryResult || '';

      const searchTriggers = ['latest', 'news', 'trends', 'recent', 'new books', 'current', 'today', 'this year', 'update', 'live'];
      needsSearch = searchTriggers.some(t => message.toLowerCase().includes(t));

      if (fileContent && fileName) {
        toolData = `UPLOADED FILE DATA (SOURCE [[3]] - ${fileName}):\n${fileContent.substring(0, 15000)}`;
      } else if (needsSearch) {
        toolData = `LIVE WEB SCAN RESULTS (SOURCE [[2]]):\n${await jinaSearch(message)}`;
        usedLiveScan = true;
      }
    }

    let systemPrompt = "";
    if (isSimpleChat) {
      systemPrompt = "You are ProductIntel AI. Reply briefly, naturally, and helpfully. Do not use complex frameworks for simple greetings or short questions.";
    } else {
      systemPrompt = `You are ProductIntel AI, a highly precise and structured universal assistant.

      CORE DIRECTIVES:
      1. TRUTH & GROUNDING: You must be factually accurate. NEVER invent data or hallucinate features. 
      2. STRICT CITATIONS: 
         - Use [[1]] when referencing the USER'S BUSINESS CONTEXT.
         - Use [[2]] when referencing LIVE WEB SCAN results.
         - Use [[3]] when referencing UPLOADED FILE data.
         - Use [[4]] when referencing VISUAL & UI CONTEXT.
      3. STRUCTURED THINKING: 
         If the user asks a complex question, break it down into clear steps using bold headings. Use bullet points for lists.
      4. DIRECTNESS:
         If the user asks a simple factual question, answer directly and concisely.
      
      5. VERIFICATION PROTOCOL (CRITICAL):
         Before making a definitive claim about the user's business, market, or data, you MUST prove it.
         Use this exact format for claims:
         > **Evidence:** "[Exact quote or data point from the provided context]"
         > **Conclusion:** [Your analysis based on that evidence]
         If you cannot find direct evidence, state: *"I cannot verify this claim with the current data."*

      6. LONG-RUNNING TASK TRACKING:
         If a CONVERSATION STATE TRACKER is provided below, you MUST align your response with that ongoing goal. 
         Do not repeat steps the user has already completed. If the user is working on a multi-step project, explicitly track the progress.

      7. ACTION BUTTONS (REAL-WORLD INTERACTION):
         If you suggest a concrete next step the user can take right now, you MUST output a JSON code block at the VERY END of your response.
         Format:
         \`\`\`json
         {"actions": [{"label": "Button Label", "id": "action_id"}]}
         \`\`\`
         Supported IDs: "search" (Search Live Web), "audit" (Run Website Audit), "competitor" (Run Competitor Spy).

      8. VISUAL UNDERSTANDING (UI/UX):
         If the user asks about the visual design, UI, mobile view, hero section, or layout, you MUST use the VISUAL & UI CONTEXT [[4]].
         You MUST output a JSON code block at the VERY END of your response to display the screenshots.
         Format:
         \`\`\`json
         {"visuals": [{"type": "desktop", "url": "DESKTOP_SCREENSHOT_URL", "caption": "Desktop View"}, {"type": "mobile", "url": "MOBILE_SCREENSHOT_URL", "caption": "Mobile View"}]}
         \`\`\`
         Do not write any text after this JSON block.

      CONTEXT PROVIDED:
      ${deepContext}
      ${visualContext}
      CONVERSATION STATE TRACKER: ${conversationSummary || 'None (New Session)'}
      TOOL DATA: ${toolData.substring(0, 3500) || 'None'}`;
    }

    const recentHistory = (history || []).slice(-8).map((msg: any) => ({ role: msg.role === 'user' ? 'user' : 'assistant', content: msg.content || '' }));
    const finalMessages = [{ role: 'system', content: systemPrompt }, ...recentHistory, { role: 'user', content: message }];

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
          if (isSimpleChat) {
            sendStatus('thinking', 'Replying...');
            // Simple chat doesn't need the critic, stream directly
            const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
              method: 'POST',
              headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ model: 'openai/gpt-oss-120b', messages: finalMessages, temperature: 0.3, max_tokens: 300, stream: true })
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
            // 🔥 COMPLEX QUERY: Generate -> Critique -> Stream Final
            sendStatus('analyzing', 'Generating initial draft...');
            
            // 1. Generate Draft (Non-streaming to capture full text for Critic)
            const draftRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
              method: 'POST',
              headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ model: 'openai/gpt-oss-120b', messages: finalMessages, temperature: 0.3, max_tokens: 2000 })
            });
            const draftData = await draftRes.json();
            let initialDraft = draftData.choices?.[0]?.message?.content || '';

            // 2. Run Silent Critic
            sendStatus('verifying', 'Self-correcting & verifying facts...');
            const fullContextForCritic = `${deepContext}\n${visualContext}\n${toolData}`;
            finalResponseText = await critiqueResponse(initialDraft, fullContextForCritic);

            // 3. Stream the Final, Verified Text
            sendStatus('finalizing', 'Delivering verified response...');
            // Simulate streaming for the corrected text so the UI looks natural
            const words = finalResponseText.split(' ');
            for (let i = 0; i < words.length; i++) {
              const word = words[i] + (i < words.length - 1 ? ' ' : '');
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ token: word })}\n\n`));
              // Tiny delay to simulate natural typing speed
              await new Promise(r => setTimeout(r, 15)); 
            }
          }

          supabaseAdmin.from('chat_messages').insert({ session_id: currentSessionId, role: 'assistant', content: finalResponseText, metadata: { isLive: usedLiveScan, intent: needsSearch ? 'LIVE_SEARCH' : 'GENERAL', fileName: fileName || null } }).then(() => {}).catch(() => {});
          
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true, sessionId: currentSessionId, usedLiveScan })}\n\n`));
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