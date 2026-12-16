import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

async function scrapeUrl(url: string) {
  try {
    const cleanUrl = url.startsWith('http') ? url : `https://${url}`;
    const res = await fetch(`https://r.jina.ai/${cleanUrl}`, { headers: { 'Accept': 'text/plain', 'X-Timeout': '10' } });
    if (!res.ok) return null;
    const text = await res.text();
    return (text && text.length > 50) ? text.substring(0, 2000) : null;
  } catch (e) { console.error('Scrape Error:', e); return null; }
}

async function callGroq(messages: any[], maxTokens = 2048) {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'openai/gpt-oss-120b', messages, temperature: 0.7, max_tokens: maxTokens })
    });
    const data = await res.json();
    if (data.error) return `__ERR__${data.error.message}`;
    const content = data.choices?.[0]?.message?.content || '';
    return content.trim() ? content : '__ERR__empty_response';
  } catch (e) { console.error('Groq network error:', e); return '__ERR__network'; }
}

function extractObject(text: string): any {
  if (!text) return null;
  const t = text.replace(/```json/gi, '').replace(/```/g, '');
  const first = t.indexOf('{'); const last = t.lastIndexOf('}');
  if (first !== -1 && last > first) {
    const slice = t.slice(first, last + 1);
    try { return JSON.parse(slice); } catch (e) {}
    try { return JSON.parse(slice.replace(/,\s*([}\]])/g, '$1')); } catch (e) {}
  }
  return null;
}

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

function buildFallbackReport(segs: any[], buy: number, maybe: number, pass: number, relevant: number): string {
  const objections = segs.map(s => s.objection).filter(Boolean).slice(0, 3);
  const churns = segs.map(s => s.churn_trigger).filter(Boolean).slice(0, 3);
  const hostile = segs.filter(s => s.hostile && s.relevance !== 'not_applicable');
  const friendly = segs.filter(s => !s.hostile && s.relevance !== 'not_applicable');
  const hostileYes = hostile.filter(s => (s.will_buy || '').toLowerCase() === 'yes').length;
  const friendlyYes = friendly.filter(s => (s.will_buy || '').toLowerCase() === 'yes').length;
  const contradiction = (hostileYes === 0 && friendlyYes > 0)
    ? "Hostile segments rejected the product while open-minded segments showed interest — the value prop resonates, but proof and trust are missing."
    : "Relevant segments are broadly aligned; the gap is execution and credibility, not positioning.";
  const verdict = buy >= Math.ceil(relevant * 0.4) ? 'YES' : buy >= Math.ceil(relevant * 0.2) ? 'MAYBE' : 'NO';
  return `## 🧠 The Brutal Truth\nBiggest risk: ${objections[0] || 'lack of verifiable trust signals'}. Secondary blockers: ${objections.slice(1).join(' | ') || 'none recorded'}. Top churn triggers: ${churns.join(' | ') || 'none recorded'}.\n\n## 📊 The Contradiction\n${contradiction}\n\n## 🚀 The Pivot\nLead with proof: publish pricing, show real transaction outcomes, add a money-back guarantee. This attacks the #1 blocker (${objections[0] || 'trust'}) and is the fastest way to convert the ${maybe} "maybe" segments.\n\n## 🎯 Investor Verdict\n${verdict}. ${buy}/${relevant} relevant tribes would buy now, ${maybe} on the fence pending proof, ${pass} reject outright.`;
}

export async function POST(request: NextRequest) {
  try {
    const userId = request.headers.get('x-user-id');
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const { url, productDescription } = await request.json();

    let finalDescription = productDescription;
    let targetUrl = url;

    if (!targetUrl && !finalDescription) {
      const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url').eq('user_id', userId).single();
      if (onboarding?.product_url) targetUrl = onboarding.product_url;
    }
    if (targetUrl && !finalDescription) {
      const scrapedContent = await scrapeUrl(targetUrl);
      if (scrapedContent) finalDescription = `Website Content extracted from ${targetUrl}:\n\n${scrapedContent}`;
      else return NextResponse.json({ error: 'Could not scrape website. Please check the URL or paste a description.' }, { status: 400 });
    }
    if (!finalDescription || finalDescription.length < 50) {
      return NextResponse.json({ error: 'Product description is too short. Provide more details or a valid URL.' }, { status: 400 });
    }

    // 🔥 CACHE FIRST (zero credits on hit)
    const twentyFourHoursAgo = new Date(Date.now() - CACHE_TTL_MS).toISOString();
    const { data: recentSims } = await supabaseAdmin
      .from('simulations').select('*').eq('user_id', userId).eq('status', 'completed')
      .gte('created_at', twentyFourHoursAgo).limit(5);
    const cachedSim = recentSims?.find((sim: any) => finalDescription.startsWith((sim.product_description || '').substring(0, 50)));
    if (cachedSim) {
      return NextResponse.json({ success: true, simulationId: cachedSim.id, cached: true, message: 'Loaded from 24h cache — 0 credits used.', ...cachedSim });
    }

    const { data: profile, error: profileError } = await supabaseAdmin.from('profiles').select('credits').eq('id', userId).single();
    if (profileError || !profile || profile.credits < 10) {
      return NextResponse.json({ error: 'Insufficient credits', requiresUpgrade: true }, { status: 402 });
    }

    const { data: sim, error: simError } = await supabaseAdmin
      .from('simulations').insert({ user_id: userId, product_description: finalDescription.substring(0, 100), status: 'running', progress: 0 })
      .select().single();
    if (simError) throw simError;
    await supabaseAdmin.from('profiles').update({ credits: profile.credits - 10 }).eq('id', userId);

    let relevantBuy = 0, relevantPass = 0, relevantMaybe = 0, relevantTotal = 0;
    const segmentResults: any[] = [];

    for (let i = 0; i < TRIBES.length; i++) {
      const tribe = TRIBES[i];
      // 🔥 SOFTENED HOSTILITY: skeptical but fair, not forced-to-reject
      const stance = tribe.hostile
        ? "You are a SKEPTICAL, hard-to-impress customer. Demand proof before you believe claims. But if the product genuinely solves your problem, you CAN say yes — judge fairly, don't reject reflexively."
        : "You are an open-minded but cautious customer. Evaluate this product fairly based on your needs.";

      const prompt = `You are "${tribe.name}" (${tribe.demo}). Your main motivation is ${tribe.motivation}. Skepticism: ${tribe.skepticism}/10.
${stance}

PRODUCT INFO:
${finalDescription.substring(0, 1500)}

STEP 1 — RELEVANCE: Is this product plausibly something ${tribe.name} would actually use or buy? If NO (e.g. a developer CLI for a retiree, or a baby product for a corporate exec), set relevance to "not_applicable" and stop judging — do NOT vote no, just abstain.
STEP 2 — VERDICT: If relevant, decide will_buy.

Output ONLY valid JSON (no markdown):
{ "relevance": "high"|"low"|"not_applicable", "will_buy": "yes"|"no"|"maybe", "confidence_score": 1-10, "price_sensitivity": 1-10, "trust_deficit": 1-10, "reason": "short reason", "objection": "main concern", "churn_trigger": "the one thing that makes you cancel immediately" }`;

      const response = await callGroq([{ role: 'user', content: prompt }]);
      let result: any;
      if (response.startsWith('__ERR__')) {
        result = { relevance: 'low', will_buy: 'maybe', confidence_score: 5, price_sensitivity: 5, trust_deficit: 5, reason: `AI provider error: ${response.replace('__ERR__','')}`, objection: 'None', churn_trigger: 'None' };
      } else {
        result = extractObject(response);
        if (!result || !result.will_buy) {
          result = { relevance: 'low', will_buy: 'maybe', confidence_score: 5, price_sensitivity: 5, trust_deficit: 5, reason: 'Error parsing AI response', objection: 'None', churn_trigger: 'None' };
        }
      }

      const isRelevant = (result.relevance || 'low') !== 'not_applicable';
      const vb = (result.will_buy || '').toLowerCase();

      if (isRelevant) {
        relevantTotal++;
        if (vb === 'yes') relevantBuy++; else if (vb === 'no') relevantPass++; else relevantMaybe++;
      } else {
        // abstain: neutral placeholders so charts don't show false signal
        result.will_buy = 'n/a'; result.confidence_score = 0; result.price_sensitivity = 0; result.trust_deficit = 0;
        result.reason = 'Not relevant to this segment — abstained.'; result.objection = 'None'; result.churn_trigger = 'None';
      }

      segmentResults.push({ tribe: tribe.name, skepticism: tribe.skepticism, hostile: tribe.hostile, relevance: result.relevance || 'low', ...result });
      await supabaseAdmin.from('simulations').update({ progress: (i + 1) * 10 }).eq('id', sim.id);
    }

    // 🔥 If literally every tribe abstained (weird product), fall back to all 10 so we never divide by zero
    const denom = relevantTotal || 10;
    const b = relevantTotal ? relevantBuy : 0, m = relevantTotal ? relevantMaybe : 0, p = relevantTotal ? relevantPass : 0;

    const compact = segmentResults.filter(s => s.relevance !== 'not_applicable').map(s => ({
      tribe: s.tribe, verdict: s.will_buy, conf: s.confidence_score, price: s.price_sensitivity, trust: s.trust_deficit, objection: s.objection, churn: s.churn_trigger
    }));

    const finalPrompt = `You are a RUTHLESS Venture Capitalist reviewing a synthetic customer simulation of ${denom} RELEVANT segments (irrelevant segments abstained).
Results: ${JSON.stringify(compact).substring(0, 2500)}

Write a concise "Final Intelligence Report" (max 300 words) in Markdown with EXACTLY these 4 sections:
## 🧠 The Brutal Truth
## 📊 The Contradiction
## 🚀 The Pivot
## 🎯 Investor Verdict
Be specific, tie every claim to the data, do not be polite.`;

    let finalReport = await callGroq([{ role: 'user', content: finalPrompt }], 4096);
    if (finalReport.startsWith('__ERR__') || !finalReport.trim()) {
      console.error('Final report Groq failed, deterministic fallback:', finalReport);
      finalReport = buildFallbackReport(segmentResults, b, m, p, denom);
    }

    // 🔥 WEIGHTED SCORE over relevant segments only
    const weightedScore = Math.round(((b + m * 0.5) / denom) * 100);

    await supabaseAdmin.from('simulations').update({
      status: 'completed', progress: 100,
      validation_score: weightedScore,
      buy_percentage: Math.round((b / denom) * 100),
      pass_percentage: Math.round((p / denom) * 100),
      maybe_percentage: Math.round((m / denom) * 100),
      segment_results: segmentResults,
      final_report: finalReport
    }).eq('id', sim.id);

    return NextResponse.json({ success: true, simulationId: sim.id });
  } catch (e: any) {
    console.error('CRITICAL SIMULATOR ERROR:', e);
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    const userId = request.headers.get('x-user-id');
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const url = new URL(request.url);
    const id = url.searchParams.get('id');
    if (id) {
      const { data, error } = await supabaseAdmin.from('simulations').select('*').eq('id', id).single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json(data);
    }
    const { data, error } = await supabaseAdmin.from('simulations').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(20);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(data || []);
  } catch (e: any) { return NextResponse.json({ error: e.message }, { status: 500 }); }
}