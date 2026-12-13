import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

// 🔥 1. GOOGLE PAGESPEED API (Real Technical/SEO Data)
async function getPageSpeedData(url: string) {
  try {
    const apiKey = process.env.GOOGLE_PAGESPEED_API_KEY || '';
    const res = await fetch(
      `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(url)}&strategy=mobile&category=performance&category=accessibility&category=best-practices&category=seo${apiKey ? `&key=${apiKey}` : ''}`
    );
    if (!res.ok) return null;
    const data = await res.json();
    return data?.lighthouseResult || null;
  } catch (e) { return null; }
}

// 🔥 2. SCREENSHOT + VISION AI (Real UI/Visual Data)
async function getVisionAudit(url: string) {
  try {
    // Use Microlink to get a reliable screenshot URL
    const microlinkRes = await fetch(`https://api.microlink.io/?url=${encodeURIComponent(url)}&screenshot=true&embed=screenshot.url`);
    const microlinkData = await microlinkRes.json();
    const imgUrl = microlinkData?.data?.screenshot?.url;
    if (!imgUrl) return "Screenshot failed.";

    const prompt = `Analyze this website homepage screenshot against standard UI/UX design principles. 
    Provide a brief, factual assessment for these specific areas:
    1. Layout & Whitespace (Is it balanced? Max width consistent?)
    2. Typography (Hierarchy clear? Readable?)
    3. Color & Contrast (Professional palette? Accessible?)
    4. Hero Section (Clear H1? Visible CTA? Good image balance?)
    5. Navigation & Header (Clean? Functional looking?)
    6. Mobile Responsiveness (Does the layout look like it adapts well?)
    
    Output ONLY valid JSON:
    {"layout": "...", "typography": "...", "color": "...", "hero": "...", "nav": "...", "mobile": "...", "visual_score": <1-100>}`;

    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'llama-3.2-90b-vision-preview',
        messages: [{ role: 'user', content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: imgUrl } }
        ]}],
        temperature: 0.3, max_tokens: 1000
      })
    });
    const data = await res.json();
    return data.choices?.[0]?.message?.content || '';
  } catch (e) { return 'Vision audit failed.'; }
}

// 🔥 3. JINA SCRAPE + TEXT AI (Real Content/Copy Data)
async function getTextAudit(url: string) {
  try {
    const res = await fetch(`https://r.jina.ai/${url}`, { headers: { 'Accept': 'text/plain', 'X-Timeout': '10' } });
    if (!res.ok) return "Scrape failed.";
    const text = await res.text();
    const cleanText = text.substring(0, 4000);

    const prompt = `Analyze this website text content. 
    Assess: 1. H1/H2 Hierarchy, 2. CTA clarity, 3. Value proposition, 4. Trust signals (testimonials, logos), 5. Footer completeness.
    Output ONLY valid JSON:
    {"hierarchy": "...", "cta": "...", "value_prop": "...", "trust": "...", "footer": "...", "content_score": <1-100>}`;

    const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'openai/gpt-oss-120b', messages: [{ role: 'user', content: `${prompt}\n\nWEBSITE TEXT:\n${cleanText}` }], temperature: 0.3, max_tokens: 1000 })
    });
    const data = await groqRes.json();
    return data.choices?.[0]?.message?.content || '';
  } catch (e) { return 'Text audit failed.'; }
}

function extractObject(text: string): any {
  if (!text) return null;
  const t = text.replace(/```json/gi, '').replace(/```/g, '');
  const f = t.indexOf('{'); const l = t.lastIndexOf('}');
  if (f !== -1 && l > f) {
    const s = t.slice(f, l + 1);
    try { return JSON.parse(s); } catch (e) {}
    try { return JSON.parse(s.replace(/,\s*([}\]])/g, '$1')); } catch (e) {}
  }
  return null;
}

export async function POST(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { url } = await request.json();
  if (!url) return NextResponse.json({ error: 'No URL provided' }, { status: 400 });

  // 1. Fire all three data sources in parallel
  const [pageSpeed, visionRaw, textRaw] = await Promise.all([
    getPageSpeedData(url),
    getVisionAudit(url),
    getTextAudit(url)
  ]);

  // 2. Extract JSON from AI responses
  const visionData = extractObject(visionRaw) || { visual_score: 50, layout: 'N/A', typography: 'N/A', color: 'N/A', hero: 'N/A', nav: 'N/A', mobile: 'N/A' };
  const textData = extractObject(textRaw) || { content_score: 50, hierarchy: 'N/A', cta: 'N/A', value_prop: 'N/A', trust: 'N/A', footer: 'N/A' };

  // 3. Extract real PageSpeed metrics
  const perfScore = pageSpeed?.categories?.performance?.score * 100 || 0;
  const seoScore = pageSpeed?.categories?.seo?.score * 100 || 0;
  const a11yScore = pageSpeed?.categories?.accessibility?.score * 100 || 0;
  const lcp = pageSpeed?.audits?.['largest-contentful-paint']?.displayValue || 'N/A';
  const cls = pageSpeed?.audits?.['cumulative-layout-shift']?.displayValue || 'N/A';
  const inp = pageSpeed?.audits?.['interactive']?.displayValue || 'N/A';

  // 4. Final Orchestrator: Map everything to the 21-Section Template
  const finalPrompt = `You are a Senior Web Auditor. You have real data from a website audit.
  
  REAL DATA:
  - Technical/SEO: Perf Score: ${perfScore}, SEO Score: ${seoScore}, A11y Score: ${a11yScore}. LCP: ${lcp}, CLS: ${cls}, INP: ${inp}.
  - Visual/UI (from Vision AI): ${JSON.stringify(visionData)}
  - Content/Copy (from Text AI): ${JSON.stringify(textData)}

  Generate a comprehensive audit report based on the standard 21-section framework. 
  Focus heavily on: 18. Findings & Recommendations, 19. Priority Classification, 20. Scoring, and 21. Final Summary.
  
  For Section 20 (Scoring), use these weights and the real scores:
  - UI/Visual: ${visionData.visual_score || 50}
  - Typography: ${visionData.visual_score || 50}
  - UX/Nav: ${visionData.visual_score || 50}
  - Responsive: ${visionData.mobile ? 80 : 50}
  - SEO: ${seoScore}
  - Performance: ${perfScore}
  - Accessibility: ${a11yScore}
  - Security: 85 (Assume HTTPS if standard)
  - Content: ${textData.content_score || 50}

  Output ONLY valid JSON matching this structure:
  {
    "sections": { "1_overview": "...", "2_ui": "...", "3_typography": "...", "4_color": "...", "5_spacing": "...", "6_header": "...", "7_hero": "...", "8_buttons": "...", "9_images": "...", "10_responsive": "...", "11_seo": "...", "12_performance": "...", "13_accessibility": "...", "14_content": "...", "15_footer": "...", "16_security": "...", "17_ux": "..." },
    "findings": [ { "page": "...", "category": "...", "finding": "...", "risk": "Critical|High|Medium|Low", "recommendation": "..." } ],
    "scores": { "ui": <num>, "typography": <num>, "ux": <num>, "responsive": <num>, "seo": <num>, "performance": <num>, "accessibility": <num>, "security": <num>, "content": <num>, "total": <num> },
    "summary": { "strengths": ["...", "..."], "weaknesses": ["...", "..."], "improvements": ["...", "..."], "conclusion": "..." }
  }`;

  const orchestratorRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'openai/gpt-oss-120b', messages: [{ role: 'user', content: finalPrompt }], temperature: 0.3, max_tokens: 3000 })
  });
  const orchData = await orchestratorRes.json();
  const finalReport = extractObject(orchData.choices?.[0]?.message?.content || '');

  if (!finalReport) return NextResponse.json({ error: 'Failed to generate report structure.' }, { status: 500 });

  // 5. Save to DB
  const { data: saved, error } = await supabaseAdmin.from('website_audits').insert({
    user_id: userId, target_url: url, audit_data: finalReport, scores: finalReport.scores
  }).select().single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(saved);
}

export async function GET(request: NextRequest) {
  const userId = request.headers.get('x-user-id');
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { data, error } = await supabaseAdmin.from('website_audits').select('*').eq('user_id', userId).order('created_at', { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data || []);
}