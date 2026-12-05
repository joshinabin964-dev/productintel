import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

export async function POST(request: NextRequest) {
  try {
    const { url, metrics } = await request.json();

    if (!url) return NextResponse.json({ error: 'URL is required' }, { status: 400 });

    // 1. Check Cache
    const { data: cachedData } = await supabaseAdmin.from('ai_audit_cache').select('*').eq('url', url).single();
    if (cachedData && cachedData.report) {
      return NextResponse.json({ 
        report: cachedData.report, 
        metrics: cachedData.metrics || metrics, // Return metrics from cache
        cached: true 
      });
    }

    // 2. TRIM METRICS (Prevents payload timeout)
    const summaryMetrics = {
      lcp: metrics?.coreWebVitals?.lcp || 0,
      cls: metrics?.coreWebVitals?.cls || 0,
      inp: metrics?.coreWebVitals?.inp || 0,
      lighthouse_score: metrics?.lighthouseScore || 0,
      has_screenshot: !!metrics?.pageScreenshotDesktop
    };

    // 3. THE PROMPT
    const prompt = `Analyze this website URL and its metrics. Return ONLY valid JSON matching this exact structure. Do not include markdown, no \`\`\`json tags, no text outside the JSON.

URL: ${url}
Metrics: ${JSON.stringify(summaryMetrics)}

JSON Structure:
{
  "overall_score": 75,
  "executive_summary": "Two sentence summary.",
  "pillars": [
    {"name": "Performance", "score": 70, "analysis": "Brief analysis", "findings": [{"severity": "Major", "title": "Issue", "description": "Desc", "fix": "Fix"}]},
    {"name": "UX & CRO", "score": 80, "analysis": "...", "findings": []},
    {"name": "SEO", "score": 65, "analysis": "...", "findings": []},
    {"name": "Accessibility", "score": 85, "analysis": "...", "findings": []},
    {"name": "Security", "score": 90, "analysis": "...", "findings": []}
  ],
  "verified_findings": [
    {"id": "f1", "title": "Finding", "department": "UI/UX Testing", "original_severity": "Major", "verifier_personas": ["Evidence_1", "Bug_Rep_4"], "v_score": 85, "status": "VERIFIED", "validated_severity": "Critical", "decision_explanation": "Why", "evidence": "Evidence"}
  ],
  "roadmap": {"30_days": "...", "60_days": "...", "90_days": "..."}
}`;

    // 4. CALL GROQ
    const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.GROQ_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'openai/gpt-oss-120b',
        messages: [
          { role: 'system', content: 'You are an expert web auditor. You output ONLY raw JSON. No markdown formatting.' },
          { role: 'user', content: prompt }
        ],
        temperature: 0.2,
      }),
    });

    if (!groqRes.ok) {
      const errText = await groqRes.text();
      console.error('Groq API Error:', groqRes.status, errText);
      return NextResponse.json({ error: `Groq API failed: ${groqRes.status}` }, { status: 500 });
    }
    
    const groqData = await groqRes.json();
    const aiText = groqData.choices[0]?.message?.content || '';

    // 5. ROBUST JSON PARSING
    let advancedReport: any = null;
    
    try {
      advancedReport = JSON.parse(aiText);
    } catch (e) {
      const cleanText = aiText.replace(/```json/g, '').replace(/```/g, '').trim();
      const startIdx = cleanText.indexOf('{');
      const endIdx = cleanText.lastIndexOf('}');
      if (startIdx !== -1 && endIdx !== -1) {
        try {
          advancedReport = JSON.parse(cleanText.substring(startIdx, endIdx + 1));
        } catch (e2) {
          console.error('JSON parse failed completely:', e2);
        }
      }
    }

    if (!advancedReport) {
      return NextResponse.json({ error: 'AI returned invalid data structure.' }, { status: 500 });
    }

    // 6. Flatten findings
    let findingsArray: any[] = [];
    if (advancedReport.pillars) {
      advancedReport.pillars.forEach((pillar: any) => {
        if (pillar.findings) findingsArray = [...findingsArray, ...pillar.findings];
      });
    }

    // 7. Save to DB
    await supabaseAdmin.from('ai_audit_cache').upsert({
      url: url,
      analysis: advancedReport.executive_summary || '',
      findings: findingsArray,
      report: advancedReport, 
      metrics: metrics,
      model: 'openai/gpt-oss-120b',
      created_at: new Date().toISOString()
    }, { onConflict: 'url' });

    return NextResponse.json({ 
      report: advancedReport, 
      metrics: metrics, // Return metrics to UI
      cached: false 
    });

  } catch (error: any) {
    console.error('AI Analyst Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}