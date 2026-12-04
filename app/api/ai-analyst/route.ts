import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

export async function POST(request: NextRequest) {
  try {
    const { url, metrics } = await request.json();

    if (!url) {
      return NextResponse.json({ error: 'URL is required' }, { status: 400 });
    }

    // 1. Check Cache First (Save money and time)
    const { data: cachedData } = await supabaseAdmin
      .from('ai_audit_cache')
      .select('*')
      .eq('url', url)
      .single();

    if (cachedData) {
      return NextResponse.json({ 
        analysis: cachedData.analysis, 
        findings: cachedData.findings || [],
        metrics: cachedData.metrics || metrics, // Use cached metrics if available
        cached: true 
      });
    }

    // 2. Prepare the Prompt for the AI
    const prompt = `
      You are an expert web performance and UX auditor. 
      Analyze the following website URL and its technical metrics.
      
      URL: ${url}
      Metrics: ${JSON.stringify(metrics)}
      
      Provide a comprehensive executive summary (2-3 paragraphs) analyzing the site's performance, accessibility, and SEO based on the metrics.
      
      Then, provide a JSON array of exactly 3 to 5 specific, actionable findings. Each finding must have:
      - "severity": "Critical", "Major", or "Minor"
      - "title": A short, punchy title
      - "description": What the issue is
      - "fix": How to fix it
      
      Format your response EXACTLY like this:
      **EXECUTIVE SUMMARY**
      [Your summary here]

      **FINDINGS**
      \`\`\`json
      [
        { "severity": "Major", "title": "...", "description": "...", "fix": "..." }
      ]
      \`\`\`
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
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.7,
      }),
    });

    if (!groqRes.ok) throw new Error('Groq API failed');
    const groqData = await groqRes.json();
    const aiText = groqData.choices[0]?.message?.content || '';

    // 4. Parse the AI Response
    let analysisText = aiText;
    let findingsArray: any[] = [];

    // Extract Executive Summary
    const summaryMatch = aiText.match(/\*\*EXECUTIVE SUMMARY\*\*([\s\S]*?)\*\*FINDINGS\*\*/i);
    if (summaryMatch) {
      analysisText = summaryMatch[1].trim();
    }

    // Extract JSON Findings
    const jsonMatch = aiText.match(/```json\s*([\s\S]*?)\s*```/i);
    if (jsonMatch) {
      try {
        findingsArray = JSON.parse(jsonMatch[1]);
      } catch (e) {
        console.error('Failed to parse findings JSON:', e);
      }
    }

    // 5. 🔥 SAVE TO DATABASE (The crucial step for Reports)
    const { error: dbError } = await supabaseAdmin
      .from('ai_audit_cache')
      .upsert({
        url: url,
        analysis: analysisText,
        findings: findingsArray, // Saves the array of issues
        metrics: metrics,        // Saves screenshots and CWV data
        model: 'llama-3.3-70b-versatile',
        created_at: new Date().toISOString()
      }, { onConflict: 'url' });

    if (dbError) {
      console.error('Database upsert error:', dbError);
      // Don't fail the request if DB fails, just return the AI text
    }

    return NextResponse.json({ 
      analysis: analysisText, 
      findings: findingsArray,
      metrics: metrics,
      cached: false 
    });

  } catch (error: any) {
    console.error('AI Analyst Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}