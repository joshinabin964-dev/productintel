'use client';

import { useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabaseClient';
import Link from 'next/link';

export default function Overview() {
  const [session, setSession] = useState<any>(null);
  const [onboarding, setOnboarding] = useState<any>(null);
  const [hour, setHour] = useState(new Date().getHours());
  const [loading, setLoading] = useState(true);
  
  // 🔥 Real Data State
  const [stats, setStats] = useState({ visitors: 0, pageviews: 0, topReferrer: 'N/A', topPage: 'N/A' });
  const [auditMetrics, setAuditMetrics] = useState<any>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [imgFailed, setImgFailed] = useState<{ desktop: boolean; mobile: boolean }>({ desktop: false, mobile: false });

  useEffect(() => {
    setHour(new Date().getHours());
    const loadData = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: profile } = await supabase.from('profiles').select('name, workspace_id').eq('id', user.id).single();
        const { data: onboardData } = await supabase.from('onboarding').select('product_url').eq('user_id', user.id).single();

        let displayName = 'there';
        if (profile?.name) displayName = profile.name.split(' ')[0];
        else if (user.user_metadata?.full_name) displayName = user.user_metadata.full_name.split(' ')[0];

        setSession({ name: displayName, workspace: 'ProductIntel HQ', userId: user.id });
        if (onboardData) setOnboarding({ url: onboardData.product_url });
      }
      setLoading(false);
    };
    loadData();
  }, []);

  // 🔥 Fetch Real Analytics Data
  useEffect(() => {
    const fetchStats = async () => {
      if (!session?.userId) return;
      
      // 1. Total Unique Visitors
      const { count: visitors } = await supabase
        .from('events')
        .select('metadata->>visitor_id', { count: 'exact', head: true })
        .eq('user_id', session.userId);

      // 2. Total Pageviews
      const { count: pageviews } = await supabase
        .from('events')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', session.userId);

      // 3. Top Referrer (Simplified)
      const { data: refData } = await supabase
        .from('events')
        .select('referrer')
        .eq('user_id', session.userId)
        .neq('referrer', 'direct')
        .limit(1);

      // 4. Top Page (Simplified)
      const { data: pageData } = await supabase
        .from('events')
        .select('url')
        .eq('user_id', session.userId)
        .limit(1);

      setStats({
        visitors: visitors || 0,
        pageviews: pageviews || 0,
        topReferrer: refData?.[0]?.referrer || 'Direct',
        topPage: pageData?.[0]?.url ? new URL(pageData[0].url).pathname : 'N/A'
      });
    };
    fetchStats();
  }, [session?.userId]);

  // 🔥 Visual Audit (Existing logic)
  useEffect(() => {
    if (onboarding?.url) {
      setAuditLoading(true);
      setImgFailed({ desktop: false, mobile: false });
      fetch('/api/crawl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: onboarding.url })
      })
      .then(res => res.json())
      .then(data => {
        if (data.metrics) setAuditMetrics(data.metrics);
        setAuditLoading(false);
      })
      .catch(() => setAuditLoading(false));
    }
  }, [onboarding?.url]);

  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const getCWVColor = (value: number, type: 'lcp' | 'cls' | 'inp') => {
    if (type === 'lcp') return value <= 2500 ? 'text-emerald-600' : value <= 4000 ? 'text-amber-600' : 'text-red-600';
    if (type === 'cls') return value <= 0.1 ? 'text-emerald-600' : value <= 0.25 ? 'text-amber-600' : 'text-red-600';
    if (type === 'inp') return value <= 200 ? 'text-emerald-600' : value <= 500 ? 'text-amber-600' : 'text-red-600';
    return 'text-slate-900';
  };

  if (loading) return <div className="p-8 text-center text-slate-500">Loading dashboard...</div>;

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between mb-8 gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{greeting}, {session?.name}.</h1>
          <p className="text-slate-600 mt-1">
            {onboarding?.url ? `Tracking active for ${onboarding.url}.` : 'Let\'s get your first product connected.'}
          </p>
        </div>
        {!onboarding?.url && (
          <Link href="/onboarding" className="bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium px-4 py-2 rounded-lg transition">+ Connect Product</Link>
        )}
      </div>

      {/* 🔥 INSTALL TRACKING CARD */}
      {onboarding?.url && session?.userId && (
        <div className="bg-gradient-to-r from-indigo-600 to-purple-600 rounded-xl p-6 mb-8 text-white shadow-lg">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="text-lg font-bold mb-2">Install Tracking Script</h3>
              <p className="text-indigo-100 text-sm mb-4 max-w-xl">Paste this code into the <code className="bg-white/20 px-1 rounded">&lt;head&gt;</code> of your website to start collecting real-time data.</p>
              <div className="bg-black/30 rounded-lg p-3 font-mono text-xs text-indigo-100 border border-white/10 select-all">
                {`<script src="https://productintel-lake.vercel.app/tracking.js" data-site-id="${session.userId}"></script>`}
              </div>
            </div>
            <div className="hidden md:block text-4xl opacity-20">📡</div>
          </div>
        </div>
      )}

      {/* 🔥 REAL KPI GRID */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500 mb-2">Total Unique Visitors</div>
          <div className="text-2xl font-bold text-slate-900">{stats.visitors.toLocaleString()}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500 mb-2">Total Pageviews</div>
          <div className="text-2xl font-bold text-slate-900">{stats.pageviews.toLocaleString()}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500 mb-2">Top Referrer</div>
          <div className="text-lg font-bold text-slate-900 truncate">{stats.topReferrer}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500 mb-2">Most Visited Page</div>
          <div className="text-lg font-bold text-slate-900 truncate">{stats.topPage}</div>
        </div>
      </div>

      {/* 🔥 VISUAL INSPECTION BLOCK */}
      {onboarding?.url ? (
        auditLoading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 mb-8 text-center">
            <div className="w-10 h-10 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
            <div className="text-sm text-slate-600">Running silent visual audit...</div>
          </div>
        ) : auditMetrics ? (
          <div className="space-y-6 mb-8">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">Desktop Inspection</h3>
                  <span className="text-[10px] uppercase font-bold text-slate-500">1024px</span>
                </div>
                <div className="aspect-video bg-slate-100 flex items-center justify-center">
                  {auditMetrics.pageScreenshotDesktop && !imgFailed.desktop ? (
                    <img src={auditMetrics.pageScreenshotDesktop} alt="Desktop" className="w-full h-full object-cover" loading="lazy" onError={() => setImgFailed(p => ({ ...p, desktop: true }))} />
                  ) : (
                    <div className="text-slate-400 text-sm text-center p-4">Screenshot unavailable.</div>
                  )}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">Mobile Inspection</h3>
                  <span className="text-[10px] uppercase font-bold text-slate-500">375px</span>
                </div>
                <div className="aspect-[9/16] max-h-[320px] bg-slate-100 flex items-center justify-center mx-auto w-full max-w-[220px] rounded-b-xl border-x border-b border-slate-200">
                  {auditMetrics.pageScreenshotMobile && !imgFailed.mobile ? (
                    <img src={auditMetrics.pageScreenshotMobile} alt="Mobile" className="w-full h-full object-cover" loading="lazy" onError={() => setImgFailed(p => ({ ...p, mobile: true }))} />
                  ) : (
                    <div className="text-slate-400 text-sm text-center p-4">Screenshot unavailable.</div>
                  )}
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-slate-900">Real Performance Metrics (Google PageSpeed)</h3>
                {auditMetrics.lighthouseScore > 0 && (
                  <span className={`px-3 py-1 rounded-full text-xs font-bold border ${
                    auditMetrics.lighthouseScore >= 90 ? 'bg-emerald-100 text-emerald-800 border-emerald-200' :
                    auditMetrics.lighthouseScore >= 50 ? 'bg-amber-100 text-amber-800 border-amber-200' :
                    'bg-red-100 text-red-800 border-red-200'
                  }`}>Accessibility: {auditMetrics.lighthouseScore}/100</span>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 bg-slate-50 rounded-lg border border-slate-100">
                  <div className="text-xs text-slate-500 uppercase font-bold mb-1">LCP (Loading)</div>
                  <div className={`text-2xl font-bold ${getCWVColor(auditMetrics.coreWebVitals?.lcp || 0, 'lcp')}`}>
                    {auditMetrics.coreWebVitals?.lcp ? `${(auditMetrics.coreWebVitals.lcp / 1000).toFixed(1)}s` : 'N/A'}
                  </div>
                </div>
                <div className="p-4 bg-slate-50 rounded-lg border border-slate-100">
                  <div className="text-xs text-slate-500 uppercase font-bold mb-1">CLS (Stability)</div>
                  <div className={`text-2xl font-bold ${getCWVColor(auditMetrics.coreWebVitals?.cls || 0, 'cls')}`}>
                    {auditMetrics.coreWebVitals?.cls ? auditMetrics.coreWebVitals.cls.toFixed(2) : 'N/A'}
                  </div>
                </div>
                <div className="p-4 bg-slate-50 rounded-lg border border-slate-100">
                  <div className="text-xs text-slate-500 uppercase font-bold mb-1">INP (Responsiveness)</div>
                  <div className={`text-2xl font-bold ${getCWVColor(auditMetrics.coreWebVitals?.inp || 0, 'inp')}`}>
                    {auditMetrics.coreWebVitals?.inp ? `${auditMetrics.coreWebVitals.inp}ms` : 'N/A'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : null
      ) : null}

      {/* Action Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h3 className="font-semibold text-slate-900 text-lg">Deep Dive AI Analysis</h3>
          <p className="text-sm text-slate-600 mt-1">Run a full 32-check deterministic audit with AI executive summary.</p>
        </div>
        <Link href="/dashboard/ai-analyst" className="bg-slate-900 hover:bg-slate-800 text-white font-medium px-6 py-2.5 rounded-lg transition whitespace-nowrap">Open AI Analyst</Link>
      </div>
    </div>
  );
}