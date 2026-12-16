'use client';
import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';

export default function ReviewAnalyzer() {
  const [competitors, setCompetitors] = useState<any[]>([]);
  const [analyzingUrl, setAnalyzingUrl] = useState<string | null>(null);
  const [activeAnalysis, setActiveAnalysis] = useState<any>(null);
  const [notice, setNotice] = useState('');

  useEffect(() => { loadCompetitors(); }, []);

  const loadCompetitors = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const res = await fetch('/api/review-analyzer', { headers: { 'x-user-id': user.id } });
    const data = await res.json();
    if (Array.isArray(data)) {
      setCompetitors(data);
      const firstCompleted = data.find((c: any) => c.review_analysis);
      if (firstCompleted && !activeAnalysis) {
        setActiveAnalysis({ url: firstCompleted.url, name: firstCompleted.name, ...(firstCompleted.review_analysis || {}) });
      }
    }
  };

  const handleViewSaved = (comp: any) => {
    if (comp.review_analysis) setActiveAnalysis({ url: comp.url, name: comp.name, ...(comp.review_analysis || {}) });
  };

  const handleForceReanalyze = async (url: string, name: string) => {
    setAnalyzingUrl(url); setActiveAnalysis(null); setNotice('');
    const { data: { user } } = await supabase.auth.getUser(); if (!user) return;
    const res = await fetch('/api/review-analyzer', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-user-id': user.id }, body: JSON.stringify({ url, name, force: true }) });
    const data = await res.json();
    if (res.ok && data.analysis) {
      setActiveAnalysis({ url, name, ...data.analysis });
      setCompetitors(prev => prev.map(c => c.url === url ? { ...c, review_analysis: data.analysis } : c));
    } else { setNotice('⚠️ ' + (data.error || 'Re-analysis failed.')); }
    setAnalyzingUrl(null);
  };

  const handleAnalyze = async (url: string, name: string) => {
    setAnalyzingUrl(url); setActiveAnalysis(null); setNotice('');
    const { data: { user } } = await supabase.auth.getUser(); if (!user) return;
    const res = await fetch('/api/review-analyzer', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-user-id': user.id }, body: JSON.stringify({ url, name }) });
    const data = await res.json();
    if (res.ok && data.analysis) {
      setActiveAnalysis({ url, name, ...data.analysis });
      setCompetitors(prev => prev.map(c => c.url === url ? { ...c, review_analysis: data.analysis } : c));
    } else { setNotice('⚠️ ' + (data.error || 'Analysis failed.')); }
    setAnalyzingUrl(null);
  };

  // 🔥 VISUAL CHART: Calculate category percentages
  const getCategoryBreakdown = () => {
    if (!activeAnalysis?.what_users_hate) return [];
    const counts: Record<string, number> = {};
    activeAnalysis.what_users_hate.forEach((h: any) => {
      const cat = (typeof h === 'object' && h.category) ? h.category : 'Other';
      counts[cat] = (counts[cat] || 0) + 1;
    });
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    return Object.entries(counts).map(([name, count]) => ({ name, count, percent: Math.round((count / total) * 100) })).sort((a, b) => b.count - a.count);
  };

  const renderComplaint = (h: any, i: number) => {
    const text = typeof h === 'string' ? h : h?.text || 'No complaint text';
    const source = typeof h === 'object' ? h?.source : null;
    const category = typeof h === 'object' ? h?.category : null;
    return (
      <div key={i} className="bg-red-50 border border-red-100 p-3 rounded-lg text-sm text-red-800">
        <div className="flex items-start gap-2">
          <span className="text-red-600 mt-0.5">⚠️</span>
          <div className="flex-1">
            <p className="mb-1">{text}</p>
            <div className="flex flex-wrap gap-2 text-xs">
              {category && <span className="px-2 py-0.5 bg-red-100 text-red-700 rounded-full font-medium">{category}</span>}
              {source && source !== 'not stated' && (
                <a href={source} target="_blank" rel="noopener noreferrer" className="px-2 py-0.5 bg-white text-red-600 rounded-full font-medium hover:bg-red-100 transition">🔗 Source</a>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const trendsUrl = activeAnalysis?.name || activeAnalysis?.url ? `https://trends.google.com/trends/explore?q=${encodeURIComponent(activeAnalysis.name || activeAnalysis.url)}` : '';

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">⭐ Review Analyzer</h1>
        <p className="text-slate-600 mt-1">Find your competitors' bad reviews and steal their customers.</p>
      </div>

      {notice && <div className="mb-6 p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg text-sm font-medium">{notice}</div>}

      {competitors.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <div className="text-6xl mb-4">🕵️</div>
          <h3 className="text-xl font-bold text-slate-900 mb-2">No rivals tracked yet</h3>
          <p className="text-slate-600 max-w-md mx-auto">Go to <strong>Competitor Spy</strong> first to discover your rivals.</p>
        </div>
      ) : (
        <div className="space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {competitors.map((comp, i) => {
              const isCompleted = !!comp.review_analysis;
              const isAnalyzing = analyzingUrl === comp.url;
              return (
                <div key={i} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-col justify-between">
                  <div>
                    <div className="text-xs font-bold text-slate-400 uppercase mb-1">Rival #{i + 1}</div>
                    <div className="font-semibold text-slate-900 truncate mb-2" title={comp.url}>{comp.name || comp.url}</div>
                    <div className={`text-xs font-bold px-2 py-1 rounded-full w-fit ${isCompleted ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                      {isCompleted ? '✅ Analyzed' : '⏳ Pending'}
                    </div>
                  </div>
                  <div className="mt-4 space-y-2">
                    {isCompleted ? (
                      <>
                        <button onClick={() => handleViewSaved(comp)} className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-lg transition flex items-center justify-center gap-2">📂 View Saved Review</button>
                        <button onClick={() => handleForceReanalyze(comp.url, comp.name)} disabled={isAnalyzing} className="w-full py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-lg transition disabled:opacity-50 flex items-center justify-center gap-2">
                          {isAnalyzing ? <div className="w-3 h-3 border-2 border-slate-400 border-t-transparent rounded-full animate-spin"></div> : '🔄 Re-analyze (fresh scan)'}
                        </button>
                      </>
                    ) : (
                      <button onClick={() => handleAnalyze(comp.url, comp.name)} disabled={isAnalyzing} className="w-full py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold rounded-lg transition disabled:opacity-50 flex items-center justify-center gap-2">
                        {isAnalyzing ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div> : '⭐ Analyze Reviews'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {activeAnalysis && (
            <div className="bg-white border-2 border-indigo-100 rounded-xl p-8 shadow-lg animate-in fade-in slide-in-from-bottom-4">
              <div className="flex items-center justify-between mb-6 border-b border-slate-100 pb-4">
                <div className="flex items-center gap-3">
                  <h2 className="text-xl font-bold text-slate-900">📊 Review Analysis: {activeAnalysis.name || activeAnalysis.url}</h2>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${activeAnalysis.source === 'live' ? 'bg-emerald-100 text-emerald-700' : 'bg-indigo-100 text-indigo-700'}`}>
                    {activeAnalysis.source === 'live' ? '🔴 Live Reviews' : '🧠 AI Synthesis'}
                  </span>
                </div>
                <button onClick={() => setActiveAnalysis(null)} className="text-slate-400 hover:text-slate-600 text-sm">Close</button>
              </div>

              {/* 🔥 VISUAL: Google Trends Button */}
              {trendsUrl && (
                <div className="mb-6 flex justify-end">
                  <a href={trendsUrl} target="_blank" rel="noopener noreferrer" className="px-4 py-2 bg-blue-50 border border-blue-200 text-blue-700 text-sm font-bold rounded-lg hover:bg-blue-100 transition flex items-center gap-2">
                    📈 View Google Trends for {activeAnalysis.name || 'this brand'}
                  </a>
                </div>
              )}

              <div className="space-y-6">
                {/* 🔥 VISUAL: Category Breakdown Chart */}
                {getCategoryBreakdown().length > 0 && (
                  <div>
                    <h3 className="text-sm font-bold text-slate-700 uppercase mb-3">📊 Pain Point Breakdown</h3>
                    <div className="space-y-2">
                      {getCategoryBreakdown().map((cat, i) => (
                        <div key={i} className="flex items-center gap-3">
                          <div className="w-24 text-xs font-bold text-slate-600">{cat.name}</div>
                          <div className="flex-1 h-3 bg-slate-100 rounded-full overflow-hidden">
                            <div className="h-full bg-red-500 rounded-full" style={{ width: `${cat.percent}%` }}></div>
                          </div>
                          <div className="w-12 text-xs text-slate-500 text-right">{cat.percent}%</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <h3 className="text-sm font-bold text-red-600 uppercase mb-3">😡 What Users Hate</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {activeAnalysis.what_users_hate?.map((h: any, i: number) => renderComplaint(h, i))}
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-emerald-600 uppercase mb-3">❤️ What Users Love</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {activeAnalysis.what_users_love?.map((l: string, i: number) => (
                      <div key={i} className="bg-emerald-50 border border-emerald-100 p-3 rounded-lg text-sm text-emerald-800">✅ {l}</div>
                    ))}
                  </div>
                </div>

                <div className="bg-indigo-50 border border-indigo-200 p-5 rounded-xl">
                  <h3 className="text-sm font-bold text-indigo-800 uppercase mb-2">💡 Your Opportunity (How to Steal Their Customers)</h3>
                  <p className="text-indigo-900 font-medium whitespace-pre-wrap">{activeAnalysis.opportunity}</p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}