'use client';

import { useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabaseClient';
import Link from 'next/link';

export default function Overview() {
  const [session, setSession] = useState<any>(null);
  const [onboarding, setOnboarding] = useState<any>(null);
  const [hour, setHour] = useState(new Date().getHours());
  const [loading, setLoading] = useState(true);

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
      .then(data => { if (data.metrics) setAuditMetrics(data.metrics); setAuditLoading(false); })
      .catch(() => setAuditLoading(false));
    }
  }, [onboarding?.url]);

  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const getCWVColor = (value: number, type: 'lcp' | 'cls' | 'inp') => {
    if (!value) return 'text-slate-400'; // 🔥 FIX: unmeasured = grey, not green
    if (type === 'lcp') return value <= 2500 ? 'text-emerald-600' : value <= 4000 ? 'text-amber-600' : 'text-red-600';
    if (type === 'cls') return value <= 0.1 ? 'text-emerald-600' : value <= 0.25 ? 'text-amber-600' : 'text-red-600';
    if (type === 'inp') return value <= 200 ? 'text-emerald-600' : value <= 500 ? 'text-amber-600' : 'text-red-600';
    return 'text-slate-900';
  };

  if (loading) return <div className="p-8 text-center text-slate-500">Loading dashboard...</div>;

  return (
    <div className="p-4 md:p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between mb-6 md:mb-8 gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900">{greeting}, {session?.name}.</h1>
          <p className="text-slate-600 text-sm md:text-base mt-1">
            {onboarding?.url ? `Tracking active for ${onboarding.url}.` : 'Let\'s get your first product connected.'}
          </p>
        </div>
        {!onboarding?.url && (
          <Link href="/onboarding" className="bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium px-4 py-2 rounded-lg transition">+ Connect Product</Link>
        )}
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
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-6">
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
                {/* 🔥 MOBILE FIX: Increased max-width so it looks substantial on phones */}
                <div className="aspect-[9/16] max-h-[320px] bg-slate-100 flex items-center justify-center mx-auto w-full max-w-[260px] rounded-b-xl border-x border-b border-slate-200">
                  {auditMetrics.pageScreenshotMobile && !imgFailed.mobile ? (
                    <img src={auditMetrics.pageScreenshotMobile} alt="Mobile" className="w-full h-full object-cover" loading="lazy" onError={() => setImgFailed(p => ({ ...p, mobile: true }))} />
                  ) : (
                    <div className="text-slate-400 text-sm text-center p-4">Screenshot unavailable.</div>
                  )}
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base md:text-lg font-bold text-slate-900">Real Performance Metrics (Google PageSpeed)</h3>
                {auditMetrics.lighthouseScore > 0 && (
                  <span className={`px-3 py-1 rounded-full text-xs font-bold border ${
                    auditMetrics.lighthouseScore >= 90 ? 'bg-emerald-100 text-emerald-800 border-emerald-200' :
                    auditMetrics.lighthouseScore >= 50 ? 'bg-amber-100 text-amber-800 border-amber-200' :
                    'bg-red-100 text-red-800 border-red-200'
                  }`}>Accessibility: {auditMetrics.lighthouseScore}/100</span>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 md:gap-4">
                <div className="p-3 md:p-4 bg-slate-50 rounded-lg border border-slate-100">
                  <div className="text-xs text-slate-500 uppercase font-bold mb-1">LCP (Loading)</div>
                  <div className={`text-2xl font-bold ${getCWVColor(auditMetrics.coreWebVitals?.lcp || 0, 'lcp')}`}>
                    {auditMetrics.coreWebVitals?.lcp ? `${(auditMetrics.coreWebVitals.lcp / 1000).toFixed(1)}s` : 'N/A'}
                  </div>
                </div>
                <div className="p-3 md:p-4 bg-slate-50 rounded-lg border border-slate-100">
                  <div className="text-xs text-slate-500 uppercase font-bold mb-1">CLS (Stability)</div>
                  <div className={`text-2xl font-bold ${getCWVColor(auditMetrics.coreWebVitals?.cls || 0, 'cls')}`}>
                    {auditMetrics.coreWebVitals?.cls ? auditMetrics.coreWebVitals.cls.toFixed(2) : 'N/A'}
                  </div>
                </div>
                <div className="p-3 md:p-4 bg-slate-50 rounded-lg border border-slate-100">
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
    </div>
  );
}