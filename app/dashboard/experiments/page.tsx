'use client';
import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';

export default function GrowthEngine() {
  const [strategy, setStrategy] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'roadmap' | 'assets'>('overview');

  useEffect(() => { loadStrategy(); }, []);

  const loadStrategy = async () => {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const res = await fetch('/api/growth-engine', { headers: { 'x-user-id': user.id } });
    const data = await res.json();
    if (res.ok && data) setStrategy(data);
    setLoading(false);
  };

  const handleGenerate = async () => {
    setGenerating(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const res = await fetch('/api/growth-engine', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-user-id': user.id },
      body: JSON.stringify({})
    });
    const data = await res.json();
    if (res.ok) { setStrategy(data); } 
    else { alert(data.error || 'Generation failed.'); }
    setGenerating(false);
  };

  if (loading) return <div className="p-8 text-center text-slate-500">Loading Growth Engine...</div>;

  if (!strategy) {
    return (
      <div className="p-6 md:p-8 max-w-4xl mx-auto text-center">
        <div className="bg-white border border-slate-200 rounded-2xl p-12 shadow-sm">
          <div className="text-6xl mb-4">🚀</div>
          <h1 className="text-2xl font-bold text-slate-900 mb-2">AI Growth Engine</h1>
          <p className="text-slate-600 max-w-lg mx-auto mb-8">
            Transform your market intelligence into a measurable 30-day execution plan. 
            <br/><span className="text-xs text-slate-400 mt-2 block">Requires data from Simulator, Competitor Spy, Review Analyzer, or Website Audit.</span>
          </p>
          <button onClick={handleGenerate} disabled={generating} className="px-8 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition disabled:opacity-50 shadow-lg flex items-center gap-2 mx-auto">
            {generating ? <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>Synthesizing Intelligence...</> : '🧠 Generate Growth Strategy'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">🚀 AI Growth Engine</h1>
          <p className="text-slate-600 mt-1">Evidence-based growth plan synthesized from your intelligence modules.</p>
        </div>
        <button onClick={handleGenerate} disabled={generating} className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold rounded-lg transition disabled:opacity-50 flex items-center gap-2">
          {generating ? 'Regenerating...' : '🔄 Regenerate Strategy'}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-6 border-b border-slate-200">
        {(['overview', 'roadmap', 'assets'] as const).map(tab => (
          <button key={tab} onClick={() => setActiveTab(tab)} className={`px-4 py-2 text-sm font-medium transition border-b-2 ${activeTab === tab ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
            {tab === 'overview' ? '📊 Diagnosis & Opportunities' : tab === 'roadmap' ? '📅 30-Day Roadmap' : '🛠️ Execution Assets'}
          </button>
        ))}
      </div>

      {/* OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="bg-gradient-to-br from-indigo-600 to-indigo-800 rounded-2xl p-8 text-white shadow-lg">
            <div className="text-indigo-200 text-sm font-bold uppercase tracking-wider mb-2">Growth Health Score</div>
            <div className="text-6xl font-black mb-4">{strategy.health_score}<span className="text-2xl text-indigo-300">/100</span></div>
            <p className="text-indigo-100 max-w-2xl italic">"{strategy.diagnosis}"</p>
          </div>

          <div>
            <h2 className="text-lg font-bold text-slate-900 mb-4">🎯 Top Growth Opportunities (Evidence-Based)</h2>
            <div className="space-y-3">
              {strategy.opportunities?.map((opp: any, i: number) => (
                <div key={i} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm hover:shadow-md transition">
                  <div className="flex items-start justify-between mb-2">
                    <h3 className="font-bold text-slate-900">{opp.title}</h3>
                    <div className="flex gap-2">
                      <span className="text-[10px] font-bold bg-indigo-100 text-indigo-700 px-2 py-1 rounded-full uppercase">{opp.source_module}</span>
                      <span className={`text-[10px] font-bold px-2 py-1 rounded-full ${opp.impact === 'High' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-700'}`}>{opp.impact} Impact</span>
                    </div>
                  </div>
                  <p className="text-sm text-slate-600 italic mb-3">Evidence: "{opp.evidence}"</p>
                  <div className="grid grid-cols-2 gap-2 text-center text-xs">
                    <div className="bg-slate-50 p-2 rounded"><div className="font-bold text-slate-900">{opp.impact}</div><div className="text-slate-500">Impact</div></div>
                    <div className="bg-slate-50 p-2 rounded"><div className="font-bold text-slate-900">{opp.effort}</div><div className="text-slate-500">Effort</div></div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ROADMAP TAB */}
      {activeTab === 'roadmap' && (
        <div className="space-y-4">
          {Object.entries(strategy.roadmap || {}).map(([week, data]: [string, any]) => (
            <div key={week} className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 bg-indigo-100 text-indigo-700 rounded-full flex items-center justify-center font-bold">{week.replace('week_', '')}</div>
                <h3 className="text-lg font-bold text-slate-900">{data.focus}</h3>
              </div>
              <ul className="space-y-2 ml-13 pl-13">
                {data.actions?.map((action: string, i: number) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-slate-700">
                    <span className="text-indigo-500 mt-1">✓</span> {action}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {/* ASSETS TAB */}
      {activeTab === 'assets' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
            <h3 className="text-lg font-bold text-slate-900 mb-4">🔍 SEO Meta Tags (Ready to Copy)</h3>
            <div className="space-y-4">
              {strategy.assets?.meta_titles?.map((title: string, i: number) => (
                <div key={i} className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                  <div className="text-xs font-bold text-slate-500 mb-1">Title {i + 1}</div>
                  <div className="text-sm font-medium text-slate-900">{title}</div>
                  <div className="text-xs text-slate-600 mt-2">{strategy.assets?.meta_descriptions?.[i]}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
              <h3 className="text-lg font-bold text-slate-900 mb-4">🎯 CTA Rewrites</h3>
              <div className="space-y-3">
                {strategy.assets?.cta_rewrites?.map((cta: string, i: number) => (
                  <div key={i} className="p-3 bg-indigo-50 rounded-lg border border-indigo-100 text-sm font-medium text-indigo-900">"{cta}"</div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
              <h3 className="text-lg font-bold text-slate-900 mb-4">📝 Blog Content Topics</h3>
              <ul className="space-y-2">
                {strategy.assets?.blog_topics?.map((topic: string, i: number) => (
                  <li key={i} className="text-sm text-slate-700 flex gap-2"><span className="text-indigo-500">•</span> {topic}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}