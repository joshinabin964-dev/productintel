import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'crypto';

// 🔥 In-memory cache (per server instance). For production at scale, use Redis or Supabase.
const cache = new Map<string, { analysis: string; timestamp: number }>();
const CACHE_TTL = 1000 * 60 * 60 * 24; // 24 hours

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { url, findings } = body;

    if (!url || !findings || !Array.isArray(findings)) {
      return NextResponse.json({ error: 'Missing URL or findings' }, { status: 400 });
    }

    // 🔥 Deterministic cache key: same URL + same findings = same result, $0
    const cacheKey = createHash('sha256')
      .update(`${url}::${JSON.stringify(findings)}`)
      .digest('hex');

    const cached = cache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
      return NextResponse.json({ analysis: cached.analysis, cached: true });
    }

    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'Groq API key not configured in Vercel env vars' }, { status: 500 });
    }

    // 🔥 Build a strict, finding-only prompt. The LLM is a translator, not an inventor.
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

    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0, // 🔥 deterministic — same input, same output
        max_tokens: 500,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      return NextResponse.json({ error: `Groq API error: ${errText}` }, { status: 502 });
    }

    const data = await response.json();
    const analysis = data.choices?.[0]?.message?.content || 'No analysis generated.';

    cache.set(cacheKey, { analysis, timestamp: Date.now() });

    return NextResponse.json({ analysis, cached: false });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}