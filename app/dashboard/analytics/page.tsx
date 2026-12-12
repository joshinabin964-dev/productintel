'use client';
import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';

const SOURCE_ICONS: Record<string, string> = { 
  Reddit: '👽', 
  News: '📰', 
  'Product Hunt': '🚀', 
  Social: '💬', 
  Web: '🌐' 
};

export default function MarketRadar() {
  const [radar, setRadar] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [sort, setSort] = useState<'threat' | 'opportunity'>('opportunity');
  const [manualNiche, setManualNiche] = useState('');

  useEffect(() => { loadRadar(); }, []);

  const loadRadar = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const res = await fetch('/api/market-radar', { headers: { 'x-user-id': user.id } });
    const d = await res.json();
    if (res.ok) setRadar(d);
    setLoading(false);
  };

  const handleScan = async () => {
    setScanning(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const res = await fetch('/api/market-radar', { 
      method: 'POST', 
      headers: { 'Content-Type': 'application/json', 'x-user-id': user.id }, 
      body: JSON.stringify({ niche: manualNiche }) 
    });
    const d = await res.json();
    if (res.ok) setRadar(d); 
    else alert(d.error || 'Scan failed.');
    setScanning(false);
  };

  const freshness = (radar?.last_scanned_at) ? (Date.now() - new Date(radar.last_scanned_at).getTime()) / 3600000 : 999;
  const freshDot = freshness < 24 ? 'bg-emerald-500' : freshness < 168 ? 'bg-amber-500' : 'bg-red-500';

  const signals = [...(radar?.signals || [])].sort((a, b) => sort === 'threat' ? b.threat_level - a.threat_level : b.opportunity_score - a.opportunity_score);
  const highThreat = signals.filter((s: any) => s.threat_level >= 7).length;

  if (loading) return <div className="p-8 text-center text-slate-500">Loading radar...</div>;

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">📡 Actionable Market Radar</h1>
          <p className="text-slate-600 mt-1">Live multi-source scan: Reddit, News, Product Hunt & Social — with counter-moves.</p>
        </div>
        <button onClick={handleScan} disabled={scanning} className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition disabled:opacity-50 shadow flex items-center gap-2">
          {scanning ? <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>Scanning live...</> : '📡 Scan Live Now'}
        </button>
      </div>

      {/* Manual Niche Input */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 mb-6">
        <label className="text-sm font-medium text-slate-700 mb-2 block">Your Market Niche (be specific for better results):</label>
        <div className="flex gap-3">
          <input 
            type="text" 
            value={manualNiche} 
            onChange={(e) => setManualNiche(e.target.value)} 
            placeholder="e.g., project management for freelancers, e-commerce for pet supplies, SaaS for small gyms"
            className="flex-1 px-4 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 text-sm"
          />
        </div>
        <p className="text-xs text-slate-500 mt-2">Leave blank to auto-detect from your connected product URL.</p>
      </div>

      {!radar ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <div className="text-6xl mb-4">📡</div>
          <h3 className="text-xl font-bold text-slate-900 mb-2">Radar offline</h3>
          <p className="text-slate-600 max-w-md mx-auto">Hit <strong>Scan Live Now</strong> to pull real-time market shifts from across the web.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Status bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4 text-sm flex-wrap">
              <span className="flex items-center gap-2">
                <span className={`w-3 h-3 rounded-full ${freshDot} animate-pulse`}></span> 
                Last scan: {freshness < 1 ? 'just now' : `${Math.round(freshness)}h ago`}
              </span>
              <span className="text-slate-400">|</span>
              <span className="text-slate-600">Sources: {radar.sources_scanned?.join(', ') || 'N/A'}</span>
              <span className="text-slate-400">|</span>
              <span className="text-slate-600">Niche: <strong className="text-indigo-700">{radar.niche}</strong></span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <span className={`font-bold ${highThreat > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                {highThreat} high-threat shift{highThreat !== 1 ? 's' : ''}
              </span>
              <div className="flex bg-slate-100 rounded-lg p-0.5">
                <button onClick={() => setSort('opportunity')} className={`px-3 py-1 text-xs font-bold rounded ${sort === 'opportunity' ? 'bg-white text-indigo-600 shadow' : 'text-slate-500'}`}>
                  By Opportunity
                </button>
                <button onClick={() => setSort('threat')} className={`px-3 py-1 text-xs font-bold rounded ${sort === 'threat' ? 'bg-white text-indigo-600 shadow' : 'text-slate-500'}`}>
                  By Threat
                </button>
              </div>
            </div>
          </div>

          {radar.summary && (
            <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-4 text-sm text-indigo-900 font-medium">
              🧠 {radar.summary}
            </div>
          )}

          {/* Signal cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {signals.map((s: any, i: number) => (
              <div key={i} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm hover:shadow-md transition">
                <div className="flex items-start justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-lg">{SOURCE_ICONS[s.source_type] || '📡'}</span>
                    <span className="text-[10px] font-bold text-slate-500 uppercase bg-slate-100 px-2 py-0.5 rounded-full">{s.source_type}</span>
                    <span className="text-[10px] text-slate-400">· {s.freshness_days}d ago</span>
                  </div>
                  <div className="flex gap-1">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${s.threat_level >= 7 ? 'bg-red-100 text-red-700' : s.threat_level >= 4 ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>
                      Threat {s.threat_level}
                    </span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${s.opportunity_score >= 7 ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                      Opp {s.opportunity_score}
                    </span>
                  </div>
                </div>
                <h3 className="font-bold text-slate-900 mb-2">{s.title}</h3>
                <p className="text-sm text-slate-600 mb-3">{s.summary}</p>
                <div className="bg-emerald-50 border border-emerald-100 rounded-lg p-3 mb-3">
                  <div className="text-[10px] font-bold text-emerald-700 uppercase mb-1">⚔️ Your Counter-Move</div>
                  <p className="text-sm text-emerald-900 font-medium">{s.counter_move}</p>
                </div>
                {s.evidence_url && (
                  <a href={s.evidence_url} target="_blank" rel="noopener noreferrer" className="text-xs text-indigo-600 hover:underline flex items-center gap-1">
                    🔗 View live source
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}