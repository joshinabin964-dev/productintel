'use client';

import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';
import EmptyState from '../../../components/EmptyState';

export default function Audience() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchData = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      try {
        const res = await fetch('/api/audience', { headers: { 'x-user-id': user.id } });
        const result = await res.json();
        if (res.ok) setData(result);
        else setError(result.error);
      } catch (err) {
        setError('Failed to load intelligence');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const getCWVColor = (value: number | undefined, type: 'lcp' | 'cls' | 'inp') => {
    if (!value || value === 0) return 'text-slate-400';
    if (type === 'lcp') return value <= 2500 ? 'text-emerald-600' : value <= 4000 ? 'text-amber-600' : 'text-red-600';
    if (type === 'cls') return value <= 0.1 ? 'text-emerald-600' : value <= 0.25 ? 'text-amber-600' : 'text-red-600';
    if (type === 'inp') return value <= 200 ? 'text-emerald-600' : value <= 500 ? 'text-amber-600' : 'text-red-600';
    return 'text-slate-900';
  };

  if (loading) return <div className="p-8 text-center text-slate-500">Loading intelligence...</div>;

  if (!data && !error) {
    return (
      <div className="p-6 md:p-8 max-w-7xl mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">Audience & Intelligence</h1>
          <p className="text-slate-600 mt-1">Real-time user behavior and pre-launch readiness.</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl">
          <EmptyState
            iconPath="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
            title="No data yet"
            message="Connect your product and run a simulation or AI Audit to see insights."
            requirement="Requires a connected product URL."
            actionLabel="Go to Simulator"
            actionHref="/dashboard/simulator"
          />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 md:p-8 max-w-7xl mx-auto">
        <div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-lg">{error}</div>
      </div>
    );
  }

  const audit = data.audit;
  const audience = data.audience;
  const cwv = audit?.cwv || {};
  const lcp = cwv.lcp ? (cwv.lcp / 1000).toFixed(1) + 's' : 'N/A';
  const cls = cwv.cls ? cwv.cls.toFixed(2) : 'N/A';
  const inp = cwv.inp ? cwv.inp + 'ms' : 'N/A';

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">Audience & Intelligence</h1>
        <p className="text-slate-600 mt-1">Real-time user behavior and pre-launch readiness for <span className="font-mono text-indigo-600">{data.url}</span></p>
      </div>

      {/* 🔥 SECTION 1: REAL AUDIENCE DATA (If exists) */}
      {audience && (
        <div className="mb-10">
          <h2 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            Live Audience Data
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
              <div className="text-xs uppercase tracking-wider font-bold text-slate-500 mb-2">Total Events Tracked</div>
              <div className="text-4xl font-bold text-slate-900">{audience.totalVisitors.toLocaleString()}</div>
              <div className="text-xs text-emerald-600 mt-2 font-medium">● Live Data</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm md:col-span-2">
              <div className="text-xs uppercase tracking-wider font-bold text-slate-500 mb-4">Top Referrers</div>
              <div className="space-y-3">
                {audience.topReferrers.map((r: any, i: number) => (
                  <div key={i} className="flex justify-between items-center text-sm">
                    <span className="text-slate-700 font-medium truncate">{r.source}</span>
                    <span className="text-slate-500 font-mono">{r.count} hits</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          
          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
            <div className="text-xs uppercase tracking-wider font-bold text-slate-500 mb-4">Most Visited Pages</div>
            <div className="space-y-3">
              {audience.topPages.map((p: any, i: number) => (
                <div key={i} className="flex justify-between items-center text-sm border-b border-slate-100 pb-2 last:border-0">
                  <span className="text-slate-700 font-mono truncate max-w-[70%]">{p.path}</span>
                  <span className="text-slate-500 font-bold">{p.views} views</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 🔥 SECTION 2: MARKET & SEO INTELLIGENCE (If audit exists) */}
      {audit && (
        <div>
          <h2 className="text-lg font-bold text-slate-900 mb-4">Market & SEO Intelligence</h2>
          
          {/* Top Metrics Row */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
            <div className="bg-gradient-to-br from-indigo-600 to-indigo-800 rounded-xl p-6 text-white shadow-lg">
              <div className="text-xs uppercase tracking-wider font-bold text-indigo-200 mb-2">Launch Readiness</div>
              <div className="flex items-end gap-2">
                <div className="text-5xl font-bold">{audit.overallScore}</div>
                <div className="text-xl text-indigo-300 mb-1">/100</div>
              </div>
              <div className="text-xs text-indigo-200 mt-4">Based on SEO, Performance, and Accessibility.</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
              <div className="text-xs uppercase tracking-wider font-bold text-slate-500 mb-2">SEO Health</div>
              <div className="flex items-end gap-2 mb-3">
                <div className={`text-4xl font-bold ${audit.seoScore >= 80 ? 'text-emerald-600' : audit.seoScore >= 60 ? 'text-amber-600' : 'text-red-600'}`}>
                  {audit.seoScore}
                </div>
                <div className="text-lg text-slate-400 mb-1">/100</div>
              </div>
              <p className="text-xs text-slate-600 line-clamp-3">{audit.seoAnalysis}</p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
              <div className="text-xs uppercase tracking-wider font-bold text-slate-500 mb-4">Core Web Vitals</div>
              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-slate-600">LCP (Loading)</span>
                  <span className={`font-bold ${getCWVColor(cwv.lcp, 'lcp')}`}>{lcp}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-slate-600">CLS (Stability)</span>
                  <span className={`font-bold ${getCWVColor(cwv.cls, 'cls')}`}>{cls}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-slate-600">INP (Responsiveness)</span>
                  <span className={`font-bold ${getCWVColor(cwv.inp, 'inp')}`}>{inp}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Pre-Launch Checklist */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm mb-8">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Pre-Launch Checklist</h3>
                <p className="text-sm text-slate-500 mt-1">Critical issues to fix before going public.</p>
              </div>
              <span className="px-3 py-1 bg-red-100 text-red-700 text-xs font-bold rounded-full uppercase">
                {audit.criticalIssues.length} Action Items
              </span>
            </div>

            {audit.criticalIssues.length === 0 ? (
              <div className="text-center py-8 text-emerald-600 font-medium">
                🎉 No critical issues found! Your beta is ready for traffic.
              </div>
            ) : (
              <div className="space-y-4">
                {audit.criticalIssues.map((issue: any, idx: number) => (
                  <div key={idx} className="border border-slate-200 rounded-lg p-4 hover:border-indigo-200 transition">
                    <div className="flex items-start gap-3">
                      <div className={`mt-1 w-2 h-2 rounded-full ${issue.severity === 'Critical' ? 'bg-red-500' : 'bg-amber-500'}`} />
                      <div className="flex-1">
                        <div className="flex items-center justify-between mb-1">
                          <h4 className="font-semibold text-slate-900">{issue.title}</h4>
                          <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${issue.severity === 'Critical' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`}>
                            {issue.severity}
                          </span>
                        </div>
                        <p className="text-sm text-slate-600">{issue.fix}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 🔥 FOOTER CONTEXT */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-6">
        <h4 className="font-bold text-slate-900 mb-2">💡 Why this matters for Beta Founders</h4>
        <p className="text-sm text-slate-600 leading-relaxed">
          Whether you have real users or are just starting, this dashboard ensures your site is fast, searchable, and trustworthy. 
          Fix the checklist above, then use the <strong>Traffic Simulator</strong> to stress-test your fixes.
        </p>
      </div>
    </div>
  );
}