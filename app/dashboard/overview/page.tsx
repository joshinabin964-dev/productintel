'use client';

import { useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabaseClient';
import Link from 'next/link';

export default function Overview() {
  const [session, setSession] = useState<any>(null);
  const [onboarding, setOnboarding] = useState<any>(null);
  const [hour, setHour] = useState(new Date().getHours());
  const [feedbackCount, setFeedbackCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const [auditMetrics, setAuditMetrics] = useState<any>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  // 🔥 Track failed image loads so we show a clean fallback, not a broken icon
  const [imgFailed, setImgFailed] = useState<{ desktop: boolean; mobile: boolean }>({ desktop: false, mobile: false });

  useEffect(() => {
    setHour(new Date().getHours());
    const loadData = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: profile } = await supabase.from('profiles').select('name, workspace').eq('id', user.id).single();
        const { data: onboardData } = await supabase.from('onboarding').select('product_url').eq('user_id', user.id).single();

        let displayName = 'there';
        if (profile?.name) displayName = profile.name.split(' ')[0];
        else if (user.user_metadata?.full_name) displayName = user.user_metadata.full_name.split(' ')[0];

        setSession({ name: displayName, workspace: profile?.workspace || 'My Workspace' });
        if (onboardData) setOnboarding({ url: onboardData.product_url });
      }

      const { count } = await supabase.from('feedback').select('*', { count: 'exact', head: true });
      setFeedbackCount(count || 0);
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

  // 🔥 Reusable screenshot card with graceful fallback
  const ScreenshotCard = ({ title, size, src, failed, onFail }: any) => (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
      <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
        <span className="text-[10px] uppercase font-bold text-slate-500">{size}</span>
      </div>
      <div className={`bg-slate-100 flex items-center justify-center ${size === '1024px' ? 'aspect-video' : 'aspect-[9/16] max-h-[320px] mx-auto w-full max-w-[220px] rounded-b-xl border-x border-b border-slate-200'}`}>
        {src && !failed ? (
          <img src={src} alt={title} className="w-full h-full object-cover" loading="lazy" onError={onFail} />
        ) : (
          <div className="text-center p-4 text-slate-400 text-xs">
            <svg className="w-8 h-8 mx-auto mb-2 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
            Screenshot unavailable — page may be private or require login.
          </div>
        )}
      </div>
    </div>
  );

  if (loading) return <div className="p-8 text-center text-slate-500">Loading dashboard...</div>;

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between mb-8 gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{greeting}, {session?.name}.</h1>
          <p className="text-slate-600 mt-1">
            {onboarding?.url ? `Visual inspection and tracking active for ${onboarding.url}.` : 'Let\'s get your first product connected.'}
          </p>
        </div>
        {!onboarding?.url && (
          <Link href="/onboarding" className="bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium px-4 py-2 rounded-lg transition">+ Connect Product</Link>
        )}
      </div>

      {onboarding?.url ? (
        auditLoading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 mb-8 text-center">
            <div className="w-10 h-10 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
            <div className="text-sm text-slate-600">Running silent visual audit (Google PageSpeed) on {onboarding.url}...</div>
          </div>
        ) : auditMetrics ? (
          <div className="space-y-6 mb-8">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <ScreenshotCard
                title="Desktop Inspection" size="1024px"
                src={auditMetrics.pageScreenshotDesktop}
                failed={imgFailed.desktop}
                onFail={() => setImgFailed(p => ({ ...p, desktop: true }))}
              />
              <ScreenshotCard
                title="Mobile Inspection" size="375px"
                src={auditMetrics.pageScreenshotMobile}
                failed={imgFailed.mobile}
                onFail={() => setImgFailed(p => ({ ...p, mobile: true }))}
              />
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
        ) : (
          <div className="bg-red-50 border border-red-200 rounded-xl p-5 mb-8 text-center text-red-700">
            Could not fetch visual metrics for this URL. Check the AI Analyst tab for details.
          </div>
        )
      ) : (
        <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-5 mb-8 flex items-start gap-4">
          <div className="w-10 h-10 rounded-lg bg-indigo-100 flex items-center justify-center flex-shrink-0">
            <svg className="w-5 h-5 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
          </div>
          <div>
            <h3 className="font-semibold text-indigo-900">No product connected yet</h3>
            <p className="text-sm text-indigo-700 mt-1">Connect your first product to start receiving analytics data and visual inspections.</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        {[
          { label: 'Total registered users', value: '0' },
          { label: 'Daily active users', value: '0' },
          { label: 'Weekly active users', value: '0' },
          { label: 'Monthly active users', value: '0' },
          { label: 'Returning user %', value: '0%' },
          { label: 'Retention rate', value: '0%' },
          { label: 'Feedback submissions', value: feedbackCount.toString() },
          { label: 'Reported issues', value: '0' },
        ].map((k) => (
          <div key={k.label} className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs text-slate-500 mb-2">{k.label}</div>
            <div className="text-2xl font-bold text-slate-900">{k.value}</div>
            {k.label === 'Feedback submissions' && feedbackCount > 0 && <div className="text-xs text-emerald-600 font-medium mt-2">● Live</div>}
          </div>
        ))}
      </div>

      <div className="grid md:grid-cols-2 gap-6 mb-8">
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-semibold text-slate-900 mb-4">User activity</h3>
          <div className="h-48 flex items-center justify-center bg-slate-50 rounded-lg border border-dashed border-slate-200"><p className="text-sm text-slate-400">No data yet</p></div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-semibold text-slate-900 mb-4">Retention trend</h3>
          <div className="h-48 flex items-center justify-center bg-slate-50 rounded-lg border border-dashed border-slate-200"><p className="text-sm text-slate-400">No data yet</p></div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h3 className="font-semibold text-slate-900 text-lg">Deep Dive AI Analysis</h3>
          <p className="text-sm text-slate-600 mt-1">Run a full 32-check deterministic audit with AI executive summary on your connected product.</p>
        </div>
        <Link href="/dashboard/ai-analyst" className="bg-slate-900 hover:bg-slate-800 text-white font-medium px-6 py-2.5 rounded-lg transition whitespace-nowrap">Open AI Analyst</Link>
      </div>
    </div>
  );
}