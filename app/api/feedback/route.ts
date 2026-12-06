import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../lib/supabaseServer'; // 🔥 Fixed path

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { token, productUrl, visitorEmail, message } = body;

    if (!token || !message) return NextResponse.json({ error: 'Missing data' }, { status: 400 });

    // 1. Call Groq to analyze the feedback
    const prompt = `Analyze this user feedback for a beta product: "${message}". 
    Return ONLY a valid JSON object with these exact keys:
    - "sentiment": one of ["Angry", "Happy", "Neutral", "Confused"]
    - "category": one of ["Bug", "Feature Request", "Pricing", "UI/UX", "Other"]
    - "ai_fix": a concise, 1-sentence actionable solution for the founder to fix this issue.`;

    const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.GROQ_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'openai/gpt-oss-120b',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.3,
        max_tokens: 150
      })
    });

    const groqData = await groqRes.json();
    let analysis = { sentiment: 'Neutral', category: 'Other', ai_fix: 'Review manually.' };
    
    if (groqData.choices?.[0]?.message?.content) {
      try {
        // Extract JSON from markdown if Groq wraps it
        const jsonMatch = groqData.choices[0].message.content.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          analysis = JSON.parse(jsonMatch[0]);
        }
      } catch (e) {
        console.error('Failed to parse Groq JSON', e);
      }
    }

    // 2. Save to Supabase
    const { data, error } = await supabaseAdmin
      .from('feedback')
      .insert({
        user_id: token,
        product_url: productUrl,
        visitor_email: visitorEmail || null,
        message,
        sentiment: analysis.sentiment,
        category: analysis.category,
        ai_fix: analysis.ai_fix
      })
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ success: true, data });

  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    const userId = request.headers.get('x-user-id');
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { data, error } = await supabaseAdmin
      .from('feedback')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw error;

    return NextResponse.json({ feedback: data || [] });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}