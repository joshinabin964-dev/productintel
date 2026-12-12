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
    if (Array.isArray(data)) setCompetitors(data);
  };

  const handleAnalyze = async (url: string, name: string) => {
    setAnalyzingUrl(url);
    setActiveAnalysis(null);
    setNotice('');

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const res = await fetch('/api/review-analyzer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-user-id': user.id },
      body: JSON.stringify({ url, name })
    });

    const data = await res.json();
    if (res.ok && data.analysis) {
      setActiveAnalysis({ url, name, ...data.analysis });
      await loadCompetitors();
    } else {
      setNotice('⚠️ ' + (data.error || 'Analysis failed.'));
    }
    setAnalyzingUrl(null);
  };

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
          <p className="text-slate-600 max-w-md mx-auto">
            Go to <strong>Competitor Spy</strong> first to discover your rivals. Once they're saved, come back here to analyze their reviews.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {competitors.map((comp, i) => (
              <div key={i} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-col justify-between">
                <div>
                  <div className="text-xs font-bold text-slate-400 uppercase mb-1">Rival #{i + 1}</div>
                  <div className="font-semibold text-slate-900 truncate mb-2" title={comp.url}>{comp.name || comp.url}</div>
                  <div className={`text-xs font-bold px-2 py-1 rounded-full w-fit ${comp.review_analysis ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                    {comp.review_analysis ? '✅ Analyzed' : '⏳ Pending'}
                  </div>
                </div>
                <button
                  onClick={() => handleAnalyze(comp.url, comp.name)}
                  disabled={analyzingUrl === comp.url}
                  className="mt-4 w-full py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold rounded-lg transition disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {analyzingUrl === comp.url ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div> : '⭐ Analyze Reviews'}
                </button>
              </div>
            ))}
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

              <div className="space-y-6">
                <div>
                  <h3 className="text-sm font-bold text-red-600 uppercase mb-3">😡 What Users Hate</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {activeAnalysis.what_users_hate?.map((h: string, i: number) => (
                      <div key={i} className="bg-red-50 border border-red-100 p-3 rounded-lg text-sm text-red-800">⚠️ {h}</div>
                    ))}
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
                  <p className="text-indigo-900 font-medium">{activeAnalysis.opportunity}</p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}