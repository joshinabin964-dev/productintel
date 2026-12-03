import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { supabaseAdmin } from '../../../lib/supabaseServer';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MODEL = 'openai/gpt-oss-120b';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { url, findings } = body;

    if (!url || !findings || !Array.isArray(findings)) {
      return NextResponse.json({ error: 'Missing URL or findings' }, { status: 400 });
    }

    // 1. Deterministic cache key
    const cacheKey = createHash('sha256')
      .update(`${url}::${JSON.stringify(findings)}`)
      .digest('hex');

    // 2. Durable Supabase cache check
    const { data: cachedRow, error: cacheError } = await supabaseAdmin
      .from('ai_audit_cache')
      .select('analysis, created_at')
      .eq('cache_key', cacheKey)
      .single();

    if (!cacheError && cachedRow) {
      const age = Date.now() - new Date(cachedRow.created_at).getTime();
      if (age < CACHE_TTL_MS) {
        return NextResponse.json({ analysis: cachedRow.analysis, cached: true });
      }
      // Expired: delete it to keep table clean (fire and forget)
      supabaseAdmin.from('ai_audit_cache').delete().eq('cache_key', cacheKey);
    }

    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ 
        analysis: '⚠️ AI summary unavailable: Groq API key not configured.', 
        cached: false 
      });
    }

    // 3. Build strict prompt
    const findingsText = findings.length === 0
      ? 'No defects detected. The site passed all checks.'
      : findings.map((f: any, i: number) => 
          `${i + 1}. [${f.severity}] ${f.title}\n   Description: ${f.description}\n   Fix: ${f.recommendedFix || 'N/A'}\n   Evidence: ${f.evidence || 'N/A'}`
        ).join('\n\n');

    const prompt = `You are a senior product analyst writing a plain-English executive summary for a non-technical founder.

RULES (VIOLATING ANY RULE FAILS THE TASK):
- You may ONLY reference findings listed below. NEVER invent a finding, metric, or recommendation that isn't in the data.
- If there are 0 findings, say the site is clean. Do not fabricate issues.
- Be direct. No fluff. No "As an AI language model."

URL analyzed: ${url}

FINDINGS (${findings.length} total):
${findingsText}

OUTPUT FORMAT (max 250 words):
1. **Overall Health:** One sentence on the site's state.
2. **Top 3 Issues:** The highest-severity findings and why they matter to users/revenue.
3. **First Fix:** The single highest-impact action to take today.
4. **Persona Risk:** Which user persona (Impatient, Explorer, etc.) is most harmed, if any findings mention personas.`;

    const callGroq = async () => {
      return fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: MODEL,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0,
          max_tokens: 500,
        }),
      });
    };

    // 4. Call Groq with one retry on 429
    let response = await callGroq();
    
    if (response.status === 429) {
      // Rate limited: wait 1.5s and retry once
      await new Promise(r => setTimeout(r, 1500));
      response = await callGroq();
    }

    if (!response.ok) {
      // Graceful fallback: don't break the UI, just inform the user
      return NextResponse.json({ 
        analysis: '⚠️ AI summary temporarily unavailable (rate limit or outage). Your deterministic findings below are still 100% valid.', 
        cached: false 
      });
    }

    const data = await response.json();
    const analysis = data.choices?.[0]?.message?.content || 'No analysis generated.';

    // 5. Insert into durable cache
    await supabaseAdmin
      .from('ai_audit_cache')
      .upsert({ 
        cache_key: cacheKey, 
        url, 
        analysis, 
        model: MODEL,
        created_at: new Date().toISOString() 
      });

    return NextResponse.json({ analysis, cached: false });
  } catch (e: any) {
    return NextResponse.json({ 
      analysis: '⚠️ AI summary failed to generate. Your deterministic findings below are still 100% valid.', 
      cached: false 
    });
  }
}