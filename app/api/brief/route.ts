import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

// 🔥 JUNK GUARD: Strips HTML tags, template tokens, and obvious placeholders
function sanitizeText(text: string): string {
  if (!text) return '';
  return text
    .replace(/<[^>]*>/g, '') // Strip HTML tags (e.g., <h1>)
    .replace(/\{\{.*?\}\}/g, '') // Strip template tokens (e.g., {{brand}})
    .replace(/\b(page title|your brand|your website|lorem ipsum|todo|tbd|placeholder)\b/gi, 'the product') // Replace obvious placeholders
    .trim();
}

// 🔥 NEW: default 4-week plan used when Groq returns no plan (prevents empty section 10)
const DEFAULT_PLAN = [
  { week: "Week 1", focus: "Technical Foundation", actions: ["Audit and fix broken links and 404 errors", "Add missing meta descriptions to every page", "Optimize page load speed (compress images, defer scripts)"] },
  { week: "Week 2", focus: "Content & SEO", actions: ["Add a clear H1 heading to the homepage", "Publish 2 posts targeting your main keyword", "Submit sitemap to Google Search Console"] },
  { week: "Week 3", focus: "Conversion", actions: ["Add prominent call-to-action buttons above the fold", "Set up analytics goals for calls and bookings", "A/B test your headline variations"] },
  { week: "Week 4", focus: "Growth & Outreach", actions: ["Launch a small Google Ads campaign on your top service", "Reach out to 5 potential partners or referrers", "Create an email newsletter signup form"] },
];

export async function POST(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // 🔥 NEW: Fetch product context so the AI writes for the REAL brand
  const { data: onboarding } = await supabaseAdmin.from('onboarding').select('product_url').eq('user_id', userId).single();
  const productUrl = onboarding?.product_url || '';
  const brand = productUrl.replace(/^https?:\/\//, '').split('/')[0] || 'this product';

  // 1. Fetch all intelligence
  const { data: audit } = await supabaseAdmin.from('website_audits').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(1).single();
  const { data: sim } = await supabaseAdmin.from('simulations').select('*').eq('user_id', userId).eq('status', 'completed').order('created_at', { ascending: false }).limit(1).single();
  const { data: spy } = await supabaseAdmin.from('competitor_analyses').select('*').eq('user_id', userId).eq('status', 'completed').order('created_at', { ascending: false }).limit(1).single();
  const { data: review } = await supabaseAdmin.from('competitor_analyses').select('*').eq('user_id', userId).not('review_analysis', 'is', null).order('created_at', { ascending: false }).limit(1).single();

  // 🔥 DEBUG: log what data we actually have so we can see if audit is empty (the real cause of no plan)
  console.log('[brief] audit findings:', audit?.audit_data?.findings?.length ?? 'NO AUDIT');
  console.log('[brief] spy flaws:', spy?.analysis?.fatal_flaws?.length ?? 0);
  console.log('[brief] review complaints:', review?.review_analysis?.what_users_hate?.length ?? 0);

  // 2. Build the context for the AI
  const context = `
    AUDIT FINDINGS: ${JSON.stringify(audit?.audit_data?.findings || [])}
    SIMULATOR HOSTILE SEGMENTS: ${JSON.stringify(sim?.segment_results?.filter((s: any) => s.hostile) || [])}
    SPY FATAL FLAWS: ${JSON.stringify(spy?.analysis?.fatal_flaws || [])}
    REVIEW COMPLAINTS: ${JSON.stringify(review?.review_analysis?.what_users_hate || [])}
  `;

  // 3. Call Groq (using the working model)
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'openai/gpt-oss-120b',
        messages: [{
          role: 'system',
          content: 'You are an elite business consultant. You write clear, evidence-based briefs. You NEVER invent facts. You ONLY use the provided data. You ALWAYS return all three keys: story, plan, proof. plan MUST contain exactly 4 week objects.'
        }, {
          role: 'user',
          // 🔥 UPGRADED PROMPT: forces a 4-week plan even when data is thin, with a concrete example
          content: `Based on the following data, write a Consultant Brief for ${brand} (${productUrl}).

DATA:
${context}

RULES:
1. Write specifically for ${brand}. Do not say "your website" or "the site". Name the product.
2. NO placeholders. Do not use HTML tags (like <h1>), template tokens (like {{brand}}), or generic filler.
3. The "story" must be a 2-3 paragraph executive summary.
4. The "plan" MUST have exactly 4 weeks. Each week = { week, focus, actions[] }. If the DATA is thin, still produce a real, actionable 4-week plan based on standard growth tactics for ${brand} — never return an empty plan.
5. The "proof" must cite specific numbers or findings from the DATA. If no numbers exist, cite the most important qualitative finding.

OUTPUT FORMAT (JSON ONLY):
{
  "story": "A 2-3 paragraph executive summary...",
  "plan": [
    { "week": "Week 1", "focus": "Quick wins and technical fixes", "actions": ["Action 1", "Action 2", "Action 3"] },
    { "week": "Week 2", "focus": "Content and SEO improvements", "actions": ["Action 1", "Action 2", "Action 3"] },
    { "week": "Week 3", "focus": "Conversion optimization", "actions": ["Action 1", "Action 2", "Action 3"] },
    { "week": "Week 4", "focus": "Growth and outreach", "actions": ["Action 1", "Action 2", "Action 3"] }
  ],
  "proof": ["Key data point 1", "Key data point 2", "Key data point 3"]
}`
        }],
        temperature: 0.3,
        max_tokens: 1500,
        response_format: { type: 'json_object' }
      })
    });

    const data = await res.json();
    if (data.error) {
      console.error('Groq Error:', data.error);
      return NextResponse.json({ error: 'AI generation failed' }, { status: 500 });
    }

    const content = data.choices?.[0]?.message?.content;
    let brief = JSON.parse(content.replace(/```json/g, '').replace(/```/g, '').trim());

    // 🔥 FALLBACK: if Groq skipped the plan (or returned it malformed), inject the default 4-week plan
    if (!brief.plan || !Array.isArray(brief.plan) || brief.plan.length === 0) {
      console.warn('[brief] Groq returned no plan — using DEFAULT_PLAN');
      brief.plan = DEFAULT_PLAN;
    }
    // 🔥 Also guard story/proof so the section never renders empty
    if (!brief.story || typeof brief.story !== 'string' || brief.story.trim().length < 20) {
      brief.story = `This brief outlines a 4-week growth plan for ${brand} based on the audit, competitor, and review data we collected. Start with the technical fixes, then move to content, conversion, and outreach.`;
    }
    if (!Array.isArray(brief.proof) || brief.proof.length === 0) {
      brief.proof = [`Audit captured ${audit?.audit_data?.findings?.length ?? 0} findings`, `Competitor flaws captured: ${spy?.analysis?.fatal_flaws?.length ?? 0}`, `Review complaints captured: ${review?.review_analysis?.what_users_hate?.length ?? 0}`];
    }

    // 🔥 APPLY JUNK GUARD: Sanitize the output before saving
    if (brief.story) brief.story = sanitizeText(brief.story);
    if (brief.plan && Array.isArray(brief.plan)) {
      brief.plan = brief.plan.map((week: any) => ({
        ...week,
        focus: sanitizeText(week.focus || ''),
        actions: (week.actions || []).map((action: string) => sanitizeText(action))
      }));
    }
    if (brief.proof && Array.isArray(brief.proof)) {
      brief.proof = brief.proof.map((p: string) => sanitizeText(p));
    }

    // 🔥 FIX: delete+insert prevents the "stale data" bug if upsert fails due to missing constraints
    await supabaseAdmin.from('consultant_briefs').delete().eq('user_id', userId);
    const { error: saveErr } = await supabaseAdmin.from('consultant_briefs').insert({ user_id: userId, brief_data: brief });
    if (saveErr) console.error('consultant_briefs save failed:', saveErr.message);

    return NextResponse.json(brief);
  } catch (e) {
    console.error('Brief generation error:', e);
    return NextResponse.json({ error: 'Failed to generate brief' }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data } = await supabaseAdmin.from('consultant_briefs').select('brief_data').eq('user_id', userId).order('created_at', { ascending: false }).limit(1).single();
  return NextResponse.json(data?.brief_data || null);
}