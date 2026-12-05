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

    // 2. THE ONE-SHOT SWARM MEGA-PROMPT (Slightly optimized for better JSON output)
    const prompt = `You are the Central Orchestrator of a 1,000-persona AI testing engine with a Verifier Department of 100 specialized AI personas.

Analyze this website:
URL: ${url}
Metrics: ${JSON.stringify(metrics)}

Perform a 5-Pillar Analysis (Performance, UX/CRO, SEO, Accessibility, Security). For each finding, simulate your 100 Verifier Personas applying the formula: V = 0.30(Evidence) + 0.30(Reproducibility) + 0.20(Technical) + 0.10(Context) + 0.10(Impact).

Return ONLY valid JSON with this exact structure. No markdown, no explanation outside the JSON:
{
  "overall_score": 75,
  "pillars": [
    {"name": "Performance", "score": 70, "analysis": "Brief analysis", "findings": [{"severity": "Major", "title": "Issue title", "description": "Description", "fix": "How to fix"}]},
    {"name": "UX & CRO", "score": 80, "analysis": "...", "findings": []},
    {"name": "SEO", "score": 65, "analysis": "...", "findings": []},
    {"name": "Accessibility", "score": 85, "analysis": "...", "findings": []},
    {"name": "Security", "score": 90, "analysis": "...", "findings": []}
  ],
  "verified_findings": [
    {"id": "f1", "title": "Finding title", "department": "UI/UX Testing", "original_severity": "Major", "verifier_personas": ["Evidence_1", "Bug_Rep_4"], "v_score": 85, "status": "VERIFIED", "validated_severity": "Critical", "decision_explanation": "Why verified", "evidence": "Specific evidence"}
  ],
  "roadmap": {"30_days": "...", "60_days": "...", "90_days": "..."},
  "executive_summary": "Two sentence summary"
}`;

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
          { role: 'system', content: 'You are an expert web auditor. Output ONLY valid JSON. No markdown code blocks, no explanation.' },
          { role: 'user', content: prompt }
        ],
        temperature: 0.2,
        max_tokens: 4096,
      }),
    });

    if (!groqRes.ok) {
      const errText = await groqRes.text();
      console.error('Groq API Error:', groqRes.status, errText);
      throw new Error(`Groq API failed: ${groqRes.status}`);
    }
    
    const groqData = await groqRes.json();
    const aiText = groqData.choices[0]?.message?.content || '';
    console.log('Raw AI Response (first 500 chars):', aiText.substring(0, 500));

    // 4. ROBUST JSON PARSING (Multiple strategies)
    let advancedReport: any = null;
    let findingsArray: any[] = [];
    let summaryText = '';

    // Strategy 1: Try direct parse
    try {
      advancedReport = JSON.parse(aiText);
    } catch (e) {
      console.log('Direct parse failed, trying regex extraction...');
      
      // Strategy 2: Extract JSON from markdown code blocks
      const jsonMatch = aiText.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
      if (jsonMatch) {
        try {
          advancedReport = JSON.parse(jsonMatch[1]);
        } catch (e2) {
          console.log('Markdown extraction failed, trying brace matching...');
        }
      }
      
      // Strategy 3: Find JSON object by matching braces
      if (!advancedReport) {
        const startIdx = aiText.indexOf('{');
        const endIdx = aiText.lastIndexOf('}');
        if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
          try {
            advancedReport = JSON.parse(aiText.substring(startIdx, endIdx + 1));
          } catch (e3) {
            console.error('All JSON parsing strategies failed:', e3);
          }
        }
      }
    }

    if (!advancedReport) {
      console.error('Failed to parse AI response. Raw text:', aiText.substring(0, 1000));
      return NextResponse.json({ 
        error: 'AI analysis completed but could not parse results. Please try again.',
        rawResponse: aiText.substring(0, 500)
      }, { status: 500 });
    }

    summaryText = advancedReport.executive_summary || '';
    
    // Flatten all findings from all pillars
    if (advancedReport.pillars) {
      advancedReport.pillars.forEach((pillar: any) => {
        if (pillar.findings) {
          findingsArray = [...findingsArray, ...pillar.findings];
        }
      });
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