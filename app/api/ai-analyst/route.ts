import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

export async function POST(request: NextRequest) {
  try {
    const { url, metrics } = await request.json();

    if (!url) {
      return NextResponse.json({ error: 'URL is required' }, { status: 400 });
    }

    // 1. Check Cache First
    const { data: cachedData } = await supabaseAdmin
      .from('ai_audit_cache')
      .select('*')
      .eq('url', url)
      .single();

    if (cachedData) {
      return NextResponse.json({ 
        report: cachedData.report || null, // New structure
        analysis: cachedData.analysis, 
        findings: cachedData.findings || [],
        metrics: cachedData.metrics || metrics, 
        cached: true 
      });
    }

    // 2. THE ADVANCED MEGA-PROMPT
    const prompt = `
You are the world's leading Senior Product Auditor AI, combining the expertise of a VP of Engineering, a Growth Hacker, and a UX Researcher. 

Analyze the following website URL and its technical metrics.

URL: ${url}
Technical Metrics: ${JSON.stringify(metrics)}

You must perform a deep, multi-dimensional analysis across 5 pillars:
1. PERFORMANCE & CORE WEB VITALS
2. UX & CONVERSION RATE OPTIMIZATION (CRO)
3. SEARCH ENGINE OPTIMIZATION (SEO)
4. ACCESSIBILITY & INCLUSIVITY
5. SECURITY & TRUST

For each pillar, provide a score (0-100), a brief analysis, and 1-2 specific, high-impact findings.

Finally, provide a "Strategic Roadmap" with a 30-60-90 day plan for the founder.

Output your response EXACTLY as a valid JSON object with this structure. Do not include markdown formatting like \`\`\`json, just the raw JSON:
{
  "overall_score": 85,
  "pillars": [
    {
      "name": "Performance",
      "score": 70,
      "analysis": "The site loads reasonably well but...",
      "findings": [
        { "severity": "Major", "title": "...", "description": "...", "fix": "..." }
      ]
    },
    { "name": "UX & CRO", "score": 90, "analysis": "...", "findings": [] },
    { "name": "SEO", "score": 60, "analysis": "...", "findings": [] },
    { "name": "Accessibility", "score": 80, "analysis": "...", "findings": [] },
    { "name": "Security", "score": 95, "analysis": "...", "findings": [] }
  ],
  "roadmap": {
    "30_days": "Focus on fixing the Critical LCP issue by...",
    "60_days": "Implement the new CTA strategy identified in the UX pillar...",
    "90_days": "Roll out the full accessibility compliance suite..."
  },
  "executive_summary": "A 2-sentence high-level verdict for the CEO."
}
    `;

    // 3. Call Groq API
    const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.GROQ_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        messages: [
          { role: 'system', content: 'You are an expert web auditor. You only output valid JSON. No markdown, no conversational text.' },
          { role: 'user', content: prompt }
        ],
        temperature: 0.3, // Lower temperature for more precise, analytical output
      }),
    });

    if (!groqRes.ok) throw new Error('Groq API failed');
    const groqData = await groqRes.json();
    const aiText = groqData.choices[0]?.message?.content || '';

    // 4. Parse the Advanced JSON
    let advancedReport: any = null;
    let findingsArray: any[] = [];
    let summaryText = '';

    try {
      // Clean up any accidental markdown from the LLM
      const cleanJson = aiText.replace(/```json/g, '').replace(/```/g, '').trim();
      advancedReport = JSON.parse(cleanJson);
      
      summaryText = advancedReport.executive_summary || '';
      
      // Flatten all findings from all pillars into one array for the database
      advancedReport.pillars.forEach((pillar: any) => {
        if (pillar.findings) {
          findingsArray = [...findingsArray, ...pillar.findings];
        }
      });
    } catch (e) {
      console.error('Failed to parse advanced JSON:', e);
      summaryText = aiText; // Fallback to raw text if JSON fails
    }

    // 5. SAVE TO DATABASE
    const { error: dbError } = await supabaseAdmin
      .from('ai_audit_cache')
      .upsert({
        url: url,
        analysis: summaryText,
        findings: findingsArray,
        report: advancedReport, // 🔥 Store the full advanced JSON here
        metrics: metrics,
        model: 'llama-3.3-70b-versatile (Advanced Agent)',
        created_at: new Date().toISOString()
      }, { onConflict: 'url' });

    if (dbError) console.error('Database upsert error:', dbError);

    return NextResponse.json({ 
      report: advancedReport,
      analysis: summaryText, 
      findings: findingsArray,
      metrics: metrics,
      cached: false 
    });

  } catch (error: any) {
    console.error('AI Analyst Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}