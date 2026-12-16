import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

// 🔥 COST SAFETY: 24-hour cache TTL
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

// 🔥 Jina Reader (Scrapes specific URLs)
async function scrapeUrl(url: string) {
  try {
    const cleanUrl = url.startsWith('http') ? url : `https://${url}`;
    const res = await fetch(`https://r.jina.ai/${cleanUrl}`, {
      headers: { 'Accept': 'text/plain', 'X-Timeout': '10' }
    });
    if (!res.ok) return null;
    const text = await res.text();
    return (text && text.length > 50) ? text.substring(0, 2000) : null;
  } catch (e) {
    console.error('Scrape Error:', e);
    return null;
  }
}

// 🔥 Groq Call — reasoning model needs HIGH token ceiling
async function callGroq(messages: any[], maxTokens = 2048) {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.GROQ_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ 
        model: 'openai/gpt-oss-120b', 
        messages, 
        temperature: 0.8, 
        max_tokens: maxTokens   
      })
    });
    const data = await res.json();
    if (data.error) return `__ERR__${data.error.message}`;
    return data.choices?.[0]?.message?.content || '';
  } catch (e) { 
    console.error('Groq network error:', e);
    return '__ERR__network'; 
  }
}

// 🔥 ROBUST: pull the first JSON object out of messy reasoning-model output
function extractObject(text: string): any {
  if (!text) return null;
  const t = text.replace(/```json/gi, '').replace(/```/g, '');
  const first = t.indexOf('{');
  const last = t.lastIndexOf('}');
  if (first !== -1 && last > first) {
    const slice = t.slice(first, last + 1);
    try { return JSON.parse(slice); } catch (e) {}
    try { return JSON.parse(slice.replace(/,\s*([}\]])/g, '$1')); } catch (e) {}
  }
  return null;
}

// 🔥 The 10 Tribes (With Hostile Injection & Skepticism Levels)
const TRIBES = [
  { id: 1, name: "Budget-Conscious Students", demo: "18-24, low income, high tech literacy", motivation: "Cheap & Fast", skepticism: 6, hostile: false },
  { id: 2, name: "Skeptical Investors", demo: "35-55, high net worth, risk-averse", motivation: "ROI & Scalability", skepticism: 9, hostile: true }, 
  { id: 3, name: "Busy Working Parents", demo: "30-45, mid income, time-poor", motivation: "Convenience & Reliability", skepticism: 5, hostile: false },
  { id: 4, name: "Tech-Savvy Early Adopters", demo: "25-35, mid-high income, trend hunters", motivation: "Innovation & Features", skepticism: 4, hostile: false },
  { id: 5, name: "Traditional Boomers", demo: "55+, fixed income, low tech literacy", motivation: "Trust & Simplicity", skepticism: 8, hostile: true }, 
  { id: 6, name: "Small Business Owners", demo: "30-50, variable income, stressed", motivation: "Efficiency & Cost-saving", skepticism: 7, hostile: false },
  { id: 7, name: "Eco-Conscious Millennials", demo: "25-40, mid income, values-driven", motivation: "Sustainability & Ethics", skepticism: 6, hostile: false },
  { id: 8, name: "Corporate Executives", demo: "40-60, high income, status-driven", motivation: "Prestige & Integration", skepticism: 8, hostile: true }, 
  { id: 9, name: "Freelance Creatives", demo: "20-40, variable income, flexible", motivation: "Freedom & Aesthetics", skepticism: 5, hostile: false },
  { id: 10, name: "Retirees", demo: "65+, fixed income, health-focused", motivation: "Security & Ease of Use", skepticism: 9, hostile: false }
];

export async function POST(request: NextRequest) {
  try {
    const userId = request.headers.get('x-user-id');
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { url, productDescription } = await request.json();

    // 🔥 1. AUTO-FILL PRODUCT INFO
    let finalDescription = productDescription;
    let targetUrl = url;

    if (!targetUrl && !finalDescription) {
      const { data: onboarding } = await supabaseAdmin
        .from('onboarding')
        .select('product_url')
        .eq('user_id', userId)
        .single();
      if (onboarding?.product_url) targetUrl = onboarding.product_url;
    }

    if (targetUrl && !finalDescription) {
      const scrapedContent = await scrapeUrl(targetUrl);
      if (scrapedContent) {
        finalDescription = `Website Content extracted from ${targetUrl}:\n\n${scrapedContent}`;
      } else {
        return NextResponse.json({ error: 'Could not scrape website. Please check the URL or paste a description.' }, { status: 400 });
      }
    }

    // 🔥 FAIL-FAST: Reject if description is too short (saves API calls)
    if (!finalDescription || finalDescription.length < 50) {
      return NextResponse.json({ error: 'Product description is too short. Please provide more details or a valid URL.' }, { status: 400 });
    }

    // 🔥 COST SAFETY: Check for recent cache (24h)
    // We check if the user has a completed simulation in the last 24h that matches the start of this description
    const twentyFourHoursAgo = new Date(Date.now() - CACHE_TTL_MS).toISOString();
    const { data: recentSims } = await supabaseAdmin
      .from('simulations')
      .select('*')
      .eq('user_id', userId)
      .eq('status', 'completed')
      .gte('created_at', twentyFourHoursAgo)
      .limit(5);

    if (recentSims && recentSims.length > 0) {
      // Find a match where the stored description matches the start of the current one
      const cachedSim = recentSims.find((sim: any) => 
        finalDescription.startsWith(sim.product_description.substring(0, 50))
      );
      
      if (cachedSim) {
        return NextResponse.json({ 
          success: true, 
          simulationId: cachedSim.id, 
          cached: true,
          message: 'Loaded from 24h cache (Zero API Cost)',
          ...cachedSim 
        });
      }
    }

    // 🔥 2. CREDIT CHECK (Only happens if cache miss)
    const { data: profile, error: profileError } = await supabaseAdmin
      .from('profiles')
      .select('credits')
      .eq('id', userId)
      .single();

    if (profileError || !profile || profile.credits < 10) {
      return NextResponse.json({ error: 'Insufficient credits', requiresUpgrade: true }, { status: 402 });
    }

    // 3. Create Simulation Record
    const { data: sim, error: simError } = await supabaseAdmin
      .from('simulations')
      .insert({ 
        user_id: userId, 
        product_description: finalDescription.substring(0, 100), 
        status: 'running',
        progress: 0
      })
      .select().single();
    if (simError) throw simError;

    // 🔥 4. DEDUCT 10 CREDITS (Now safe because we passed cache check)
    await supabaseAdmin.from('profiles').update({ credits: profile.credits - 10 }).eq('id', userId);

    let totalBuy = 0;
    let totalPass = 0;
    let totalMaybe = 0;
    let segmentResults: any[] = [];

    // 5. The Swarm (10 API Calls)
    for (let i = 0; i < TRIBES.length; i++) {
      const tribe = TRIBES[i];
      
      const hostileInstruction = tribe.hostile 
        ? "CRITICAL: You are a HIGHLY SKEPTICAL and HOSTILE customer. You have been burned by similar products before. Your default instinct is to REJECT this product. You must find the fatal flaw and explain why this will fail." 
        : "You are an open-minded but cautious customer. Evaluate this product fairly based on your needs.";

      const prompt = `You are evaluating this product on behalf of the "${tribe.name}" segment (${tribe.demo}). Their main motivation is ${tribe.motivation}.
      ${hostileInstruction}
      Skepticism Level: ${tribe.skepticism}/10
      
      PRODUCT INFO:
      ${finalDescription.substring(0, 1500)}
      
      Output ONLY valid JSON (no markdown, no code blocks):
      { 
        "will_buy": "yes"|"no"|"maybe", 
        "confidence_score": 1-10,
        "price_sensitivity": 1-10,
        "trust_deficit": 1-10,
        "reason": "short reason", 
        "objection": "main concern",
        "churn_trigger": "The one specific thing that would make you cancel immediately after signing up"
      }`;

      const response = await callGroq([{ role: 'user', content: prompt }]);
      
      let result: any = null;
      if (response.startsWith('__ERR__')) {
        console.error(`Groq failed for tribe ${tribe.name}:`, response);
        result = { 
          will_buy: 'maybe', confidence_score: 5, price_sensitivity: 5, trust_deficit: 5,
          reason: `AI provider error: ${response.replace('__ERR__', '')}`, 
          objection: 'None', churn_trigger: 'None' 
        };
      } else {
        result = extractObject(response);
        if (!result || !result.will_buy) {
          console.error(`Parse failed for tribe ${tribe.name}. Raw output (first 200):`, response.substring(0, 200));
          result = { 
            will_buy: 'maybe', confidence_score: 5, price_sensitivity: 5, trust_deficit: 5,
            reason: 'Error parsing AI response', objection: 'None', churn_trigger: 'None' 
          };
        }
      }

      if (result.will_buy?.toLowerCase() === 'yes') totalBuy++;
      else if (result.will_buy?.toLowerCase() === 'no') totalPass++;
      else totalMaybe++;

      segmentResults.push({ tribe: tribe.name, skepticism: tribe.skepticism, hostile: tribe.hostile, ...result });

      // Update Progress
      await supabaseAdmin.from('simulations').update({ progress: (i + 1) * 10 }).eq('id', sim.id);
    }

    // 6. Final Verifier Call - ADVERSARIAL VC LOGIC
    const finalPrompt = `You are a RUTHLESS Venture Capitalist and Market Analyst. You have just reviewed the results of a 1,000-person synthetic customer simulation.
    Results: ${JSON.stringify(segmentResults)}

    Your job is to find the TRUTH, not to be polite. Write a concise "Final Intelligence Report" (max 300 words).
    You MUST include:
    1. THE BRUTAL TRUTH: What is the single biggest fatal flaw that will kill this product?
    2. THE CONTRADICTION: Find a conflict between segments (e.g., "Making it simpler for Boomers will annoy Tech Adopters"). If none, state why the segments align.
    3. THE PIVOT: One specific, actionable change to the product or pricing that would increase the 'Will Buy' percentage by at least 20%.
    4. INVESTOR VERDICT: Would YOU invest in this right now? Yes/No and why.
    
    IMPORTANT: Start your response with a clear disclaimer: "Disclaimer: This is an AI simulation based on synthetic personas, not real human market data."`;

    const finalReport = await callGroq([{ role: 'user', content: finalPrompt }]);

    // 7. Save Final Results
    await supabaseAdmin.from('simulations').update({
      status: 'completed',
      progress: 100,
      validation_score: Math.round((totalBuy / 10) * 100),
      buy_percentage: Math.round((totalBuy / 10) * 100),
      pass_percentage: Math.round((totalPass / 10) * 100),
      maybe_percentage: Math.round((totalMaybe / 10) * 100),
      segment_results: segmentResults,
      final_report: finalReport.startsWith('__ERR__') ? 'AI provider failed during final report generation.' : finalReport
    }).eq('id', sim.id);

    return NextResponse.json({ success: true, simulationId: sim.id });

  } catch (e: any) {
    console.error('CRITICAL SIMULATOR ERROR:', e);
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

// 🔥 GET: Fetch Single OR Fetch All History
export async function GET(request: NextRequest) {
  try {
    const userId = request.headers.get('x-user-id');
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const url = new URL(request.url);
    const id = url.searchParams.get('id');

    // If ID is provided, fetch that specific simulation
    if (id) {
      const { data, error } = await supabaseAdmin.from('simulations').select('*').eq('id', id).single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json(data);
    }

    // If no ID, fetch the user's last 20 simulations (The Time Machine)
    const { data, error } = await supabaseAdmin
      .from('simulations')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(20);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(data || []);

  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}