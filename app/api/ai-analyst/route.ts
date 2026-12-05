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
    const prompt = `You are an expert web auditor AI. Analyze this website and return ONLY valid JSON.

URL: ${url}
Metrics: ${JSON.stringify(metrics)}

Return this exact JSON structure. No markdown, no explanation, just JSON:
{
  "overall_score": 75,
  "pillars": [
    {"name": "Performance", "score": 70, "analysis": "Brief analysis", "findings": [{"severity": "Major", "title": "Issue", "description": "Desc", "fix": "Fix"}]},
    {"name": "UX & CRO", "score": 80, "analysis": "...", "findings": []},
    {"name": "SEO", "score": 65, "analysis": "...", "findings": []},
    {"name": "Accessibility", "score": 85, "analysis": "...", "findings": []},
    {"name": "Security", "score": 90, "analysis": "...", "findings": []}
  ],
  "verified_findings": [
    {"id": "f1", "title": "Finding", "department": "UI/UX Testing", "original_severity": "Major", "verifier_personas": ["Evidence_1"], "v_score": 85, "status": "VERIFIED", "validated_severity": "Critical", "decision_explanation": "Why", "evidence": "Evidence"}
  ],
  "roadmap": {"30_days": "...", "60_days": "...", "90_days": "..."},
  "executive_summary": "Summary"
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
          { role: 'system', content: 'You are an expert web auditor. Output ONLY valid JSON. No markdown, no explanation.' },
          { role: 'user', content: prompt }
        ],
        temperature: 0.2,
        max_tokens: 4096,
      }),
    });

    if (!groqRes.ok) {
      const errText = await groqRes.text();
      console.error('Groq API Error:', groqRes.status, errText);
      return NextResponse.json({ error: `Groq API failed: ${groqRes.status}` }, { status: 500 });
    }
    
    const groqData = await groqRes.json();
    const aiText = groqData.choices[0]?.message?.content || '';
    
    console.log('=== RAW AI RESPONSE (first 1000 chars) ===');
    console.log(aiText.substring(0, 1000));
    console.log('=== END RAW AI RESPONSE ===');

    // 4. ROBUST JSON PARSING
    let advancedReport: any = null;
    let rawResponse = aiText;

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
          console.log('Markdown extraction failed');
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

    // 5. If parsing failed, return the raw response so we can debug
    if (!advancedReport) {
      console.error('Failed to parse AI response');
      return NextResponse.json({ 
        error: 'AI returned data but could not parse it as JSON',
        rawResponse: aiText.substring(0, 2000),
        report: null
      }, { status: 200 });
    }

    // 6. Extract findings
    let findingsArray: any[] = [];
    if (advancedReport.pillars) {
      advancedReport.pillars.forEach((pillar: any) => {
        if (pillar.findings) {
          findingsArray = [...findingsArray, ...pillar.findings];
        }
      });
    }

    // 7. SAVE TO DATABASE
    const { error: dbError } = await supabaseAdmin
      .from('ai_audit_cache')
      .upsert({
        url: url,
        analysis: advancedReport.executive_summary || '',
        findings: findingsArray,
        report: advancedReport, 
        metrics: metrics,
        model: 'llama-3.3-70b (1000-Persona Swarm)',
        created_at: new Date().toISOString()
      }, { onConflict: 'url' });

    if (dbError) console.error('Database upsert error:', dbError);

    return NextResponse.json({ 
      report: advancedReport,
      analysis: advancedReport.executive_summary || '',
      findings: findingsArray,
      metrics: metrics,
      cached: false 
    });

  } catch (error: any) {
    console.error('AI Analyst Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}