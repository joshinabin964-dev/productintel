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
        report: cachedData.report || null, 
        analysis: cachedData.analysis, 
        findings: cachedData.findings || [],
        metrics: cachedData.metrics || metrics, 
        cached: true 
      });
    }

    // 2. THE ONE-SHOT SWARM MEGA-PROMPT
    const prompt = `
You are the Central Orchestrator of a 1,000-persona AI testing engine. You command a specialized "Verifier Department" of 100 AI personas (Evidence Checkers, Bug Reproducers, False-Positive Detectors, etc.).

Analyze the following website URL and its technical metrics.

URL: ${url}
Technical Metrics: ${JSON.stringify(metrics)}

YOUR TASK:
1. Perform a 5-Pillar Analysis (Performance, UX/CRO, SEO, Accessibility, Security).
2. For every finding you generate, simulate the internal debate of your 100 Verifier Personas. 
3. Apply the Verification Mathematics formula to each finding: V = 0.30(Evidence) + 0.30(Reproducibility) + 0.20(Technical) + 0.10(Context) + 0.10(Impact). Score each 0-100.
4. Assign a final status to each finding: VERIFIED, FALSE_POSITIVE, DUPLICATE, INCONCLUSIVE, or NEEDS_MANUAL_REVIEW.
5. Provide a 30-60-90 day Strategic Roadmap.

Output your response EXACTLY as a valid JSON object. Do not include markdown formatting like \`\`\`json. Just the raw JSON:
{
  "overall_score": 85,
  "pillars": [
    {
      "name": "Performance",
      "score": 70,
      "analysis": "...",
      "findings": [
        { "severity": "Major", "title": "...", "description": "...", "fix": "..." }
      ]
    },
    { "name": "UX & CRO", "score": 90, "analysis": "...", "findings": [] },
    { "name": "SEO", "score": 60, "analysis": "...", "findings": [] },
    { "name": "Accessibility", "score": 80, "analysis": "...", "findings": [] },
    { "name": "Security", "score": 95, "analysis": "...", "findings": [] }
  ],
  "verified_findings": [
    {
      "id": "finding_1",
      "title": "Checkout button broken on mobile",
      "department": "UI/UX Testing",
      "original_severity": "Major",
      "verifier_personas": ["Evidence_1", "Bug_Rep_4", "Severity_2"],
      "v_score": 92,
      "status": "VERIFIED",
      "validated_severity": "Critical",
      "decision_explanation": "Reproduced on mobile viewport. Z-index issue confirmed.",
      "evidence": "button.checkout has z-index: -1"
    }
  ],
  "roadmap": {
    "30_days": "...",
    "60_days": "...",
    "90_days": "..."
  },
  "executive_summary": "..."
}
    `;

    // 3. Call Groq API (ONE CALL ONLY to save free tier)
    const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.GROQ_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        messages: [
          { role: 'system', content: 'You are an expert web auditor and swarm orchestrator. You only output valid JSON. No markdown, no conversational text.' },
          { role: 'user', content: prompt }
        ],
        temperature: 0.3,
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
      const cleanJson = aiText.replace(/```json/g, '').replace(/```/g, '').trim();
      advancedReport = JSON.parse(cleanJson);
      
      summaryText = advancedReport.executive_summary || '';
      
      // Flatten all findings from all pillars
      advancedReport.pillars.forEach((pillar: any) => {
        if (pillar.findings) {
          findingsArray = [...findingsArray, ...pillar.findings];
        }
      });
    } catch (e) {
      console.error('Failed to parse advanced JSON:', e);
      summaryText = aiText; 
    }

    // 5. SAVE TO DATABASE
    const { error: dbError } = await supabaseAdmin
      .from('ai_audit_cache')
      .upsert({
        url: url,
        analysis: summaryText,
        findings: findingsArray,
        report: advancedReport, 
        metrics: metrics,
        model: 'llama-3.3-70b (1000-Persona Swarm)',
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