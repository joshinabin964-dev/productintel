import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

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

    // 2. Fetch AI Audit (Optional - only if it exists)
    let auditData = null;
    const { data: audit } = await supabaseAdmin
      .from('ai_audit_cache')
      .select('*')
      .eq('url', onboarding.product_url)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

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
        .slice(0, 3)
        .map((f: any) => ({ title: f.title, severity: f.severity, fix: f.fix || f.decision_explanation }));

      auditData = {
        overallScore: report.overall_score || metrics.lighthouseScore || 0,
        seoScore: seoPillar?.score || 0,
        seoAnalysis: seoPillar?.analysis || 'No SEO analysis available.',
        cwv: metrics.coreWebVitals || {},
        criticalIssues
      };
    }

    // 3. Fetch Real Events (Optional - only if they exist)
    let audienceData = null;
    const { data: events } = await supabaseAdmin
      .from('events')
      .select('url, referrer, metadata')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1000);

    if (events && events.length > 0) {
      const totalVisitors = events.length; 
      
      // Top Pages
      const pageMap: Record<string, number> = {};
      events.forEach((e: any) => {
        if (e.url) {
          let path = e.url;
          try { path = new URL(e.url).pathname; } catch {}
          pageMap[path] = (pageMap[path] || 0) + 1;
        }
      });
      const topPages = Object.entries(pageMap).sort((a,b) => b[1]-a[1]).slice(0,5).map(([path, views]) => ({ path, views }));

      // Top Referrers
      const refMap: Record<string, number> = {};
      events.forEach((e: any) => {
        let src = 'Direct';
        if (e.referrer && e.referrer.trim() !== '') {
          try { src = new URL(e.referrer).hostname; } catch { src = e.referrer; }
        } else if (e.metadata?.source && e.metadata.source !== 'Unknown') {
          src = e.metadata.source;
        }
        refMap[src] = (refMap[src] || 0) + 1;
      });
      const topReferrers = Object.entries(refMap).sort((a,b) => b[1]-a[1]).slice(0,5).map(([source, count]) => ({ source, count }));

      audienceData = { totalVisitors, topPages, topReferrers };
    }

    return NextResponse.json({
      url: onboarding.product_url,
      audit: auditData,
      audience: audienceData
    });

  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}