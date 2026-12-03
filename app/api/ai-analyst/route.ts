import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { supabaseAdmin } from '../../../lib/supabaseServer';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MODEL = 'openai/gpt-oss-120b';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { url, metrics } = body;

    if (!url || !metrics) {
      return NextResponse.json({ error: 'Missing URL or metrics' }, { status: 400 });
    }

    const cacheKey = createHash('sha256')
      .update(`${url}::${JSON.stringify(metrics)}`)
      .digest('hex');

    const { data: cachedRow } = await supabaseAdmin
      .from('ai_audit_cache')
      .select('analysis, created_at')
      .eq('cache_key', cacheKey)
      .single();

    if (cachedRow) {
      const age = Date.now() - new Date(cachedRow.created_at).getTime();
      if (age < CACHE_TTL_MS) {
        return NextResponse.json({ analysis: cachedRow.analysis, cached: true });
      }
    }

    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ analysis: '⚠️ Groq API key missing.', cached: false });
    }

    // 🔥 TIGHTENED PROMPT (Option A)
    const prompt = `You are a senior product analyst analyzing raw server-rendered HTML metrics. You are a structural scanner, not a visual browser. 

URL: ${url}

RAW METRICS:
- Title Length: ${metrics.titleLength}
- Has Meta Description: ${metrics.hasMetaDescription}
- H1 Count: ${metrics.h1Count}
- Heading Hierarchy Errors: ${metrics.headingHierarchyErrors}
- Images Without Alt: ${metrics.imagesWithoutAlt}
- Buttons Without Text: ${metrics.buttonsWithoutText}
- Inputs Without Labels: ${metrics.inputsWithoutLabels}
- Total DOM Nodes: ${metrics.totalDomNodes}
- Form Fields: ${metrics.formFieldCount}
- Interactive Elements: ${metrics.interactiveElementCount}
- Script Tags: ${metrics.scriptTagCount}
- Inline Styles: ${metrics.inlineStyleCount}
- HTML Size (KB): ${metrics.totalHtmlSizeKB}

OUTPUT FORMAT (JSON):
{
  "summary": "2-3 sentence executive summary of the site's structural health.",
  "findings": [
    {
      "severity": "Critical" | "Major" | "Minor" | "Informational",
      "title": "Short title of the issue",
      "description": "1-2 sentence description",
      "fix": "Specific action to fix it"
    }
  ]
}

RULES (STRICT):
- If a metric is 0 or good, DO NOT list it as a finding.
- Only list actual problems based on the metrics above.
- NEVER say "no errors exist". Instead, say "no structural errors detected in the raw HTML".
- If there are no problems, return an empty findings array.`;

    const callGroq = async () => {
      return fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: MODEL, messages: [{ role: 'user', content: prompt }], temperature: 0, max_tokens: 1000 }),
      });
    };

    let response = await callGroq();
    if (response.status === 429) {
      await new Promise(r => setTimeout(r, 1500));
      response = await callGroq();
    }

    if (!response.ok) {
      return NextResponse.json({ analysis: '⚠️ AI unavailable.', cached: false });
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content || '{}';
    
    let aiResult;
    try {
      const jsonStr = content.replace(/```json\n?/g, '').replace(/```/g, '').trim();
      aiResult = JSON.parse(jsonStr);
    } catch {
      aiResult = { summary: content, findings: [] };
    }

    const finalOutput = `**EXECUTIVE SUMMARY**\n\n${aiResult.summary}\n\n**FINDINGS**\n\n${aiResult.findings.map((f: any, i: number) => `${i+1}. [${f.severity}] ${f.title}\n${f.description}\nFix: ${f.fix}`).join('\n\n')}`;

    await supabaseAdmin.from('ai_audit_cache').upsert({ cache_key: cacheKey, url, analysis: finalOutput, model: MODEL, created_at: new Date().toISOString() });

    return NextResponse.json({ analysis: finalOutput, findings: aiResult.findings, cached: false });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}