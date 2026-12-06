'use client';

import { useState } from 'react';
import { supabase } from '../../../lib/supabaseClient';

export default function MarketIntelligence() {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');

  const runAutoSpy = async () => {
    setLoading(true);
    setError('');
    setData(null);
    
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    try {
      const res = await fetch('/api/market-intel', { headers: { 'x-user-id': user.id } });
      const result = await res.json();
      
      if (!res.ok) throw new Error(result.error || 'Failed to run Auto-Spy');
      setData(result);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Market Intelligence</h1>
          <p className="text-slate-600 mt-1">Auto-Spy on competitors & hunt for real Reddit leads.</p>
        </div>
        <button
          onClick={runAutoSpy}
          disabled={loading}
          className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition disabled:opacity-50 shadow-lg flex items-center gap-2"
        >
          {loading ? (
            <>
              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              Scanning the Web...
            </>
          ) : (
            '🕵️ Run Auto-Spy & Lead Hunter'
          )}
        </button>
      </div>

      {error && (
        <div className="mb-6 p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg font-medium">
          ⚠️ {error}
        </div>
      )}

      {!data && !loading && (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <div className="text-6xl mb-4">🕵️‍♂️</div>
          <h3 className="text-xl font-bold text-slate-900 mb-2">Ready to hunt?</h3>
          <p className="text-slate-600 max-w-md mx-auto">
            Click the button above. We will scan your website, find your top competitors' weaknesses, and find real people on Reddit looking for your solution.
          </p>
        </div>
      )}

      {data && (
        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
          
          {/* 🔥 NEW: Show what the AI found */}
          <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-5">
            <h3 className="text-sm font-bold text-indigo-900 uppercase mb-2">🧠 AI Analysis Complete</h3>
            <p className="text-sm text-indigo-700 mb-1"><strong>Niche Identified:</strong> {data.niche}</p>
            <p className="text-sm text-indigo-700"><strong>Competitors Found:</strong> {data.competitors.join(', ')}</p>
          </div>

          {/* Competitor Weaknesses */}
          <div>
            <h2 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
              <span className="text-2xl">🎯</span> Competitor Weaknesses (Auto-Spy)
            </h2>
            {data.weaknesses.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {data.weaknesses.map((w: any, i: number) => (
                  <div key={i} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
                    <div className="text-xs font-bold text-red-600 uppercase mb-2">Target: {w.competitor}</div>
                    <div className="font-semibold text-slate-900 mb-2">😡 What users hate:</div>
                    <p className="text-sm text-slate-600 mb-4">{w.weakness}</p>
                    <div className="font-semibold text-emerald-700 mb-1">💡 Your Opportunity:</div>
                    <p className="text-sm text-slate-700">{w.opportunity}</p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-6 text-center">
                <p className="text-amber-800 font-medium">⚠️ No competitor weaknesses found. G2.com may have blocked the scraper. Try again in a few minutes.</p>
              </div>
            )}
          </div>

          {/* Reddit Leads */}
          <div>
            <h2 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
              <span className="text-2xl">🔥</span> Ready-to-Buy Leads (Reddit Hunter)
            </h2>
            {data.leads.length > 0 ? (
              <div className="space-y-4">
                {data.leads.map((lead: any, i: number) => (
                  <div key={i} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-col md:flex-row gap-6">
                    <div className="flex-1">
                      <div className="text-xs font-bold text-indigo-600 uppercase mb-2">Lead Found: {lead.username}</div>
                      <div className="font-semibold text-slate-900 mb-2">😩 Pain Point:</div>
                      <p className="text-sm text-slate-600">{lead.pain_point}</p>
                    </div>
                    <div className="flex-1 bg-slate-50 rounded-lg p-4 border border-slate-100">
                      <div className="text-xs font-bold text-slate-500 uppercase mb-2">📩 Copy-Paste DM Template:</div>
                      <p className="text-sm text-slate-700 italic">"{lead.dm_template}"</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-6 text-center">
                <p className="text-amber-800 font-medium">⚠️ No Reddit leads found. Reddit may have blocked the scraper. Try again in a few minutes.</p>
              </div>
            )}
          </div>

        </div>
      )}
    </div>
  );
}