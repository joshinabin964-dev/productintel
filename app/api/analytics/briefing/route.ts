import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../lib/supabaseServer';

export async function GET(request: NextRequest) {
  try {
    const userId = request.headers.get('x-user-id');
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    // 1. Get product URL
    const { data: onboarding } = await supabaseAdmin
      .from('onboarding')
      .select('product_url')
      .eq('user_id', userId)
      .single();

    if (!onboarding?.product_url) {
      return NextResponse.json({ error: 'No product connected' }, { status: 404 });
    }

    // 2. Fetch latest AI Audit (REAL DATA) with robust matching
    let audit = null;
    
    // Try exact match first
    const exact = await supabaseAdmin
      .from('ai_audit_cache')
      .select('*')
      .eq('url', onboarding.product_url)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    audit = exact.data;

    // Fallback to hostname match (catches http/https/trailing slash differences)
    if (!audit) {
      let host = onboarding.product_url;
      try { host = new URL(onboarding.product_url).host; } catch {}
      const like = await supabaseAdmin
        .from('ai_audit_cache')
        .select('*')
        .like('url', `%${host}%`)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      audit = like.data;
    }

    let auditData = null;
    if (audit) {
      const report = audit.report || {};
      const metrics = audit.metrics || {};
      const seoPillar = report.pillars?.find((p: any) => p.name === 'SEO');
      const perfPillar = report.pillars?.find((p: any) => p.name === 'Performance');
      
      const allFindings = [
        ...(report.verified_findings || []),
        ...(seoPillar?.findings || []),
        ...(perfPillar?.findings || [])
      ];
      
      const criticalIssues = allFindings
        .filter((f: any) => f.severity === 'Critical' || f.severity === 'Major')
        .slice(0, 5)
        .map((f: any) => ({
          title: f.title,
          severity: f.severity,
          fix: f.fix || f.decision_explanation,
          evidence: f.evidence
        }));

      auditData = {
        overallScore: report.overall_score ?? metrics.lighthouseScore ?? null,
        seoScore: seoPillar?.score ?? null,
        perfScore: perfPillar?.score ?? null,
        cwv: metrics.coreWebVitals || {},
        executiveSummary: report.executive_summary || '',
        criticalIssues
      };
    }

    // 3. Fetch synthetic events (LABELED SYNTHETIC DATA)
    let synthData = null;
    const { data: events } = await supabaseAdmin
      .from('events')
      .select('event_type, metadata')
      .eq('user_id', userId)
      .eq('metadata->>simulation', 'true')
      .limit(1000);

    if (events && events.length > 0) {
      const personaStats: any = {};
      events.forEach((e: any) => {
        const persona = e.metadata?.persona;
        if (!persona) return;
        if (!personaStats[persona]) personaStats[persona] = { pageviews: 0, conversions: 0 };
        if (e.event_type === 'pageview') personaStats[persona].pageviews++;
        if (e.event_type === 'conversion') personaStats[persona].conversions++;
      });
      
      const personaBreakdown = Object.entries(personaStats).map(([name, stats]: [string, any]) => {
        const convRate = stats.pageviews > 0 ? ((stats.conversions / stats.pageviews) * 100).toFixed(1) : '0.0';
        return { name, pageviews: stats.pageviews, conversions: stats.conversions, conversionRate: `${convRate}%` };
      });
      
      synthData = { totalEvents: events.length, personaBreakdown };
    }

    // 4. Call Groq for AI Executive Briefing with Solutions
    let aiBriefing = '';
    let briefingError = '';
    
    if (auditData || synthData) {
      const prompt = `You are an AI Product Manager analyzing a beta product.

REAL AUDIT DATA (from an actual crawl of the site; null means no audit run yet):
${JSON.stringify(auditData, null, 2)}

SYNTHETIC BEHAVIORAL TEST DATA (simulated personas, NOT real traffic):
${JSON.stringify(synthData, null, 2)}

Respond in EXACTLY this markdown structure:
**Launch Readiness Verdict**
[1-2 sentences: ready or not, biggest blocker]

**Top 3 Action Items**
1. Problem: [issue] Solution: [concrete fix a solo founder can do in <1 hour] Impact: [why it matters]
2. Problem: [issue] Solution: [fix] Impact: [why]
3. Problem: [issue] Solution: [fix] Impact: [why]

Be direct and honest. If no audit data, base it on the synthetic test only and say so.`;

      try {
        const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${process.env.GROQ_API_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: 'openai/gpt-oss-120b', // <-- FIXED MODEL NAME
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.5,
            max_tokens: 900
          })
        });
        
        const groqData = await groqRes.json();
        
        if (!groqRes.ok) {
          briefingError = `Groq ${groqRes.status}: ${groqData?.error?.message || 'request failed'}`;
        } else if (groqData.choices?.[0]?.message?.content) {
          aiBriefing = groqData.choices[0].message.content;
        } else {
          briefingError = 'Groq returned no content';
        }
      } catch (ge: any) {
        briefingError = `Groq fetch failed: ${ge.message}`;
      }
    }

    return NextResponse.json({ 
      audit: auditData, 
      synth: synthData, 
      aiBriefing, 
      briefingError 
    });

  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}