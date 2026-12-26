'use client';
import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';

export default function GrowthEngine() {
  const [strategy, setStrategy] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAllIssues, setShowAllIssues] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null); // 🔥 NEW: For copy button feedback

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
    setError(null);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const res = await fetch('/api/growth-engine', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-user-id': user.id },
      body: JSON.stringify({})
    });
    const data = await res.json();
    if (res.ok) { setStrategy(data); }
    else { setError(data.error || 'Generation failed. Run an Audit or Spy first.'); }
    setGenerating(false);
  };

  // 🔥 NEW: Copy to clipboard handler
  const handleCopy = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  if (loading) return <div className="p-8 text-center text-slate-500">Loading...</div>;

  if (!strategy || !strategy.fixes || strategy.fixes.length === 0) {
    return (
      <div className="p-6 md:p-8 max-w-4xl mx-auto text-center">
        <div className="bg-white border border-slate-200 rounded-2xl p-12 shadow-sm">
          <div className="text-6xl mb-4">🎯</div>
          <h1 className="text-2xl font-bold text-slate-900 mb-2">Next 3 Fixes</h1>
          <p className="text-slate-600 max-w-lg mx-auto mb-8">
            We cross-reference your Audit, Simulator, Spy, and Reviews, then rank the problems by how many sources agree.
          </p>
          {error && <p className="text-red-600 text-sm mb-6">{error}</p>}
          <button onClick={handleGenerate} disabled={generating} className="px-8 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition disabled:opacity-50 shadow-lg flex items-center gap-2 mx-auto">
            {generating ? 'Analyzing Data...' : '🔍 Find My Top 3 Fixes'}
          </button>
        </div>
      </div>
    );
  }

  const sortedFixes = [...strategy.fixes].sort((a: any, b: any) => (b.confidence || 0) - (a.confidence || 0));
  const topFixes = sortedFixes.slice(0, 3);
  const otherFixes = sortedFixes.slice(3);

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">🎯 Top 3 Fixes</h1>
          <p className="text-slate-600 mt-1">Ranked by business impact — plain English, no jargon.</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-[10px] font-mono text-slate-400 bg-slate-100 px-2 py-1 rounded">
            {strategy.engine_version || 'engine: OLD (stale deploy)'}
          </span>
          <button onClick={handleGenerate} disabled={generating} className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold rounded-lg transition disabled:opacity-50">
            {generating ? 'Re-analyzing...' : '🔄 Refresh'}
          </button>
        </div>
      </div>

      {error && <p className="text-red-600 text-sm mb-4">{error}</p>}

      <div className="space-y-6">
        {topFixes.map((fix: any, i: number) => (
          <div key={i} className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
            <div className="flex items-start justify-between mb-4">
              <div>
                <div className="text-xs font-bold text-indigo-600 uppercase tracking-wider mb-1">Fix #{i + 1}</div>
                <h3 className="text-xl font-bold text-slate-900">{fix.title}</h3>
              </div>
              <div className="flex flex-col items-end gap-1">
                <div className="flex gap-1 flex-wrap justify-end">
                  {fix.sources.map((source: string) => (
                    <span key={source} className="text-[10px] font-bold bg-indigo-100 text-indigo-700 px-2 py-1 rounded-full uppercase">
                      {source}
                    </span>
                  ))}
                </div>
                <span className="text-[10px] text-slate-400 font-medium">
                  {fix.confidence ?? '?'} source{fix.confidence > 1 ? 's' : ''} agree
                </span>
              </div>
            </div>

            <div className="bg-amber-50 rounded-lg p-4 mb-4 border border-amber-100">
              <div className="text-xs font-bold text-amber-800 mb-2 uppercase flex items-center gap-1">
                <span>💡</span> Why this matters to your business
              </div>
              <p className="text-sm text-amber-900 font-medium">{fix.before}</p>
            </div>

            <div className="bg-slate-50 rounded-lg p-4 mb-4 border border-slate-100">
              <div className="text-xs font-bold text-slate-500 mb-2 uppercase">Evidence from your page</div>
              <ul className="space-y-2">
                {fix.evidence.map((quote: string, j: number) => (
                  <li key={j} className="text-sm text-slate-700 flex gap-2">
                    <span className="text-slate-400 mt-1">•</span> "{quote}"
                  </li>
                ))}
              </ul>
            </div>

            <div className="bg-emerald-50 rounded-lg p-4 border border-emerald-100">
              <div className="text-xs font-bold text-emerald-700 mb-1 uppercase flex items-center gap-1">
                <span>✅</span> What to do next
              </div>
              <p className="text-sm font-bold text-emerald-900">{fix.after}</p>
            </div>
            
            {fix.after.includes('[') && (
              <p className="text-[10px] text-amber-600 mt-3 flex items-center gap-1 font-medium">
                ⚠️ Replace any [BRACKETED] text with your real data before publishing.
              </p>
            )}

                      {/* 🔥 NEW: Ready-to-copy fix box */}
            {fix.after && (
              <div className="mt-4 bg-slate-900 rounded-lg p-4 border border-slate-700 relative">
                <div className="text-xs font-bold text-slate-400 mb-2 uppercase flex items-center gap-1">
                  <span>📋</span> Ready-to-copy fix
                </div>
                <div className="text-sm font-mono text-emerald-400 break-words pr-10">
                  {fix.copy_ready || fix.after}
                </div>
                <button
                  onClick={() => handleCopy(fix.copy_ready, i)}
                  className="absolute top-4 right-4 p-2 bg-slate-700 hover:bg-slate-600 text-white rounded transition flex items-center justify-center"
                  title="Copy to clipboard"
                >
                  {copiedIndex === i ? (
                    <span className="text-xs font-bold text-emerald-400">Copied!</span>
                  ) : (
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
                  )}
                </button>
              </div>
            )}

            <div className="mt-4 pt-4 border-t border-slate-100">
              <p className="text-xs text-slate-500"><strong>Strategy:</strong> {fix.action}</p>
            </div>
          </div>
        ))}
      </div>

      {otherFixes.length > 0 && (
        <div className="mt-8">
          <button 
            onClick={() => setShowAllIssues(!showAllIssues)}
            className="w-full py-3 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-bold rounded-lg transition flex items-center justify-center gap-2 shadow-sm"
          >
            {showAllIssues ? 'Hide additional issues' : `See all issues (${otherFixes.length})`}
            <svg className={`w-4 h-4 transition-transform ${showAllIssues ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" /></svg>
          </button>
          {showAllIssues && (
            <div className="mt-4 space-y-4">
              {otherFixes.map((fix: any, i: number) => (
                <div key={i} className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm opacity-90">
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Additional Issue</div>
                      <h3 className="text-lg font-bold text-slate-900">{fix.title}</h3>
                    </div>
                    <div className="flex gap-1 flex-wrap justify-end">
                      {fix.sources.map((source: string) => (
                        <span key={source} className="text-[10px] font-bold bg-slate-100 text-slate-600 px-2 py-1 rounded-full uppercase">
                          {source}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="bg-slate-50 rounded-lg p-4 mb-4 border border-slate-100">
                    <div className="text-xs font-bold text-slate-500 mb-2 uppercase">The Problem</div>
                    <p className="text-sm text-slate-700">{fix.before}</p>
                  </div>
                  <div className="bg-emerald-50 rounded-lg p-4 border border-emerald-100">
                    <div className="text-xs font-bold text-emerald-700 mb-1 uppercase">The Fix</div>
                    <p className="text-sm font-bold text-emerald-900">{fix.after}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}