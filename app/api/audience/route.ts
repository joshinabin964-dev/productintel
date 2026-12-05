import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseServer';

export async function GET(request: NextRequest) {
  try {
    const userId = request.headers.get('x-user-id');
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    // 1. Get the user's connected product URL
    const { data: onboarding } = await supabaseAdmin
      .from('onboarding')
      .select('product_url')
      .eq('user_id', userId)
      .single();

    if (!onboarding?.product_url) {
      return NextResponse.json({ error: 'No product connected' }, { status: 404 });
    }

    // 2. Fetch the latest AI Audit for this URL
    const { data: audit } = await supabaseAdmin
      .from('ai_audit_cache')
      .select('*')
      .eq('url', onboarding.product_url)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (!audit) {
      return NextResponse.json({ error: 'No audit found. Run an AI Audit first.' }, { status: 404 });
    }

    // 3. Extract Market & SEO Intelligence
    const report = audit.report || {};
    const metrics = audit.metrics || {};
    
    const seoPillar = report.pillars?.find((p: any) => p.name === 'SEO');
    const perfPillar = report.pillars?.find((p: any) => p.name === 'Performance');

    // Get top 3 Critical/Major issues for the Pre-Launch Checklist
    const allFindings = [
      ...(report.verified_findings || []),
      ...(seoPillar?.findings || []),
      ...(perfPillar?.findings || [])
    ];
    
    const criticalIssues = allFindings
      .filter((f: any) => f.severity === 'Critical' || f.severity === 'Major')
      .slice(0, 3)
      .map((f: any) => ({
        title: f.title,
        severity: f.severity,
        fix: f.fix || f.decision_explanation
      }));

    return NextResponse.json({
      url: onboarding.product_url,
      overallScore: report.overall_score || metrics.lighthouseScore || 0,
      seoScore: seoPillar?.score || 0,
      seoAnalysis: seoPillar?.analysis || 'No SEO analysis available.',
      cwv: metrics.coreWebVitals || {},
      lighthouseScore: metrics.lighthouseScore || 0,
      criticalIssues: criticalIssues,
      lastAudited: audit.created_at
    });

  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}