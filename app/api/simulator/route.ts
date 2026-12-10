import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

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

// 🔥 Groq Call (Using the big model)
async function callGroq(messages: any[]) {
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
        temperature: 0.7, 
        max_tokens: 300 
      })
    });
    const data = await res.json();
    return data.choices?.[0]?.message?.content || '';
  } catch (e) { return ''; }
}

// 🔥 The 10 Tribes
const TRIBES = [
  { id: 1, name: "Budget-Conscious Students", demo: "18-24, low income, high tech literacy", motivation: "Cheap & Fast" },
  { id: 2, name: "Skeptical Investors", demo: "35-55, high net worth, risk-averse", motivation: "ROI & Scalability" },
  { id: 3, name: "Busy Working Parents", demo: "30-45, mid income, time-poor", motivation: "Convenience & Reliability" },
  { id: 4, name: "Tech-Savvy Early Adopters", demo: "25-35, mid-high income, trend hunters", motivation: "Innovation & Features" },
  { id: 5, name: "Traditional Boomers", demo: "55+, fixed income, low tech literacy", motivation: "Trust & Simplicity" },
  { id: 6, name: "Small Business Owners", demo: "30-50, variable income, stressed", motivation: "Efficiency & Cost-saving" },
  { id: 7, name: "Eco-Conscious Millennials", demo: "25-40, mid income, values-driven", motivation: "Sustainability & Ethics" },
  { id: 8, name: "Corporate Executives", demo: "40-60, high income, status-driven", motivation: "Prestige & Integration" },
  { id: 9, name: "Freelance Creatives", demo: "20-40, variable income, flexible", motivation: "Freedom & Aesthetics" },
  { id: 10, name: "Retirees", demo: "65+, fixed income, health-focused", motivation: "Security & Ease of Use" }
];

export async function POST(request: NextRequest) {
  try {
    const userId = request.headers.get('x-user-id');
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { url, productDescription } = await request.json();

    // 🔥 1. CREDIT CHECK
    const { data: profile, error: profileError } = await supabaseAdmin
      .from('profiles')
      .select('credits')
      .eq('id', userId)
      .single();

    if (profileError || !profile || profile.credits < 10) {
      return NextResponse.json({ error: 'Insufficient credits', requiresUpgrade: true }, { status: 402 });
    }

    // 🔥 2. AUTO-FILL PRODUCT INFO
    let finalDescription = productDescription;
    let targetUrl = url;

    // If no URL or description provided, try to get connected product from onboarding
    if (!targetUrl && !finalDescription) {
      const { data: onboarding } = await supabaseAdmin
        .from('onboarding')
        .select('product_url')
        .eq('user_id', userId)
        .single();
      if (onboarding?.product_url) targetUrl = onboarding.product_url;
    }

    // If we have a URL, scrape it automatically
    if (targetUrl && !finalDescription) {
      const scrapedContent = await scrapeUrl(targetUrl);
      if (scrapedContent) {
        finalDescription = `Website Content extracted from ${targetUrl}:\n\n${scrapedContent}`;
      } else {
        return NextResponse.json({ error: 'Could not scrape website. Please check the URL or paste a description.' }, { status: 400 });
      }
    }

    if (!finalDescription) {
      return NextResponse.json({ error: 'No product information provided.' }, { status: 400 });
    }

    // 3. Create Simulation Record
    const { data: sim, error: simError } = await supabaseAdmin
      .from('simulations')
      .insert({ user_id: userId, product_description: finalDescription.substring(0, 100), status: 'running' })
      .select().single();
    if (simError) throw simError;

    // 🔥 4. DEDUCT 10 CREDITS
    await supabaseAdmin.from('profiles').update({ credits: profile.credits - 10 }).eq('id', userId);

    let totalBuy = 0;
    let totalPass = 0;
    let totalMaybe = 0;
    let segmentResults: any[] = [];

    // 5. The Swarm (10 API Calls)
    for (let i = 0; i < TRIBES.length; i++) {
      const tribe = TRIBES[i];
      const prompt = `You are evaluating this product on behalf of the "${tribe.name}" segment (${tribe.demo}). Their main motivation is ${tribe.motivation}.
      
      PRODUCT INFO:
      ${finalDescription.substring(0, 1500)}
      
      Output ONLY valid JSON (no markdown):
      { "will_buy": "yes"|"no"|"maybe", "reason": "short reason", "objection": "main concern" }`;

      const response = await callGroq([{ role: 'user', content: prompt }]);
      
      let jsonStr = response.replace(/```json/g, '').replace(/```/g, '').trim();
      let result = { will_buy: 'maybe', reason: 'Error parsing', objection: 'None' };
      try { result = JSON.parse(jsonStr); } catch (e) { console.log('Parse error for tribe', tribe.name); }

      if (result.will_buy?.toLowerCase() === 'yes') totalBuy++;
      else if (result.will_buy?.toLowerCase() === 'no') totalPass++;
      else totalMaybe++;

      segmentResults.push({ tribe: tribe.name, ...result });

      // Update Progress
      await supabaseAdmin.from('simulations').update({ progress: (i + 1) * 10 }).eq('id', sim.id);
    }

    // 6. Final Verifier Call
    const finalPrompt = `Based on these 10 segment evaluations of a product:
    Results: ${JSON.stringify(segmentResults)}
    
    Write a concise "Final Intelligence Report" (max 200 words). Include:
    1. The biggest strength.
    2. The fatal flaw (most common objection).
    3. One actionable pivot to increase sales.`;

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
      final_report: finalReport
    }).eq('id', sim.id);

    return NextResponse.json({ success: true, simulationId: sim.id });

  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const id = url.searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'No ID' }, { status: 400 });

  const { data, error } = await supabaseAdmin.from('simulations').select('*').eq('id', id).single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data);
}