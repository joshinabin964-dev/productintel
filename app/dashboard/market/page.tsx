'use client';
import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';

const normalizeUrl = (u: string) => (u || '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
const hasRealContent = (a: any) => {
  if (!a) return false;
  const feats = Array.isArray(a.core_features) ? a.core_features.filter((f: string) => f && !/not stated|not publicly/i.test(f)) : [];
  const flaws = Array.isArray(a.fatal_flaws) ? a.fatal_flaws.filter((f: string) => f && !/not stated/i.test(f)) : [];
  const pricing = a.pricing_summary && !/not publicly available/i.test(a.pricing_summary);
  return (feats.length + flaws.length) > 0 || !!pricing;
};

export default function CompetitorSpy() {
  const [competitors, setCompetitors] = useState<any[]>([]);
  const [loadingDiscovery, setLoadingDiscovery] = useState(false);
  const [analyzingUrl, setAnalyzingUrl] = useState<string | null>(null);
  const [activeReport, setActiveReport] = useState<any>(null);
  const [manualUrl, setManualUrl] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => { loadCompetitors(); }, []);

  const loadCompetitors = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const res = await fetch('/api/competitor-spy', { headers: { 'x-user-id': user.id } });
    const data = await res.json();
    if (Array.isArray(data)) {
      const map = new Map<string, any>();
      for (const c of data) {
        const key = normalizeUrl(c.url);
        const prev = map.get(key);
        const curBetter = (c.status === 'completed' || hasRealContent(c.analysis));
        const prevBetter = prev && (prev.status === 'completed' || hasRealContent(prev.analysis));
        if (!prev || (curBetter && !prevBetter)) map.set(key, c);
      }
      const deduped = Array.from(map.values());
      setCompetitors(deduped);
      const firstCompleted = deduped.find((c: any) => (c.status === 'completed' || hasRealContent(c.analysis)) && c.analysis);
      if (firstCompleted && !activeReport) setActiveReport({ url: firstCompleted.url, ...firstCompleted.analysis });
    }
  };

  const handleDiscover = async () => {
    setLoadingDiscovery(true); setNotice('');
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const res = await fetch('/api/competitor-spy', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-user-id': user.id }, body: JSON.stringify({ action: 'discover' }) });
    const data = await res.json();
    if (res.ok) { if (data.found === 0) setNotice('⚠️ AI could not map your connected page to a niche. Make sure your connected product URL is a real, live product page — then hit Discover again.'); await loadCompetitors(); }
    else setNotice('⚠️ ' + (data.error || 'Discovery failed.'));
    setLoadingDiscovery(false);
  };

  const handleManualAdd = async () => {
    if (!manualUrl.trim()) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const res = await fetch('/api/competitor-spy', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-user-id': user.id }, body: JSON.stringify({ action: 'add', url: manualUrl }) });
    if (res.ok) { setManualUrl(''); setNotice(''); await loadCompetitors(); }
    else { const d = await res.json(); setNotice('⚠️ ' + (d.error || 'Add failed.')); }
  };

  const handleViewSaved = (comp: any) => { if (comp.analysis) setActiveReport({ url: comp.url, ...comp.analysis }); };

  const flipCard = (url: string, analysis: any) => {
    if (!hasRealContent(analysis)) return false;
    setActiveReport({ url, ...analysis });
    const norm = normalizeUrl(url);
    setCompetitors(prev => prev.map(c => normalizeUrl(c.url) === norm ? { ...c, status: 'completed', analysis } : c));
    return true;
  };

  const handleForceRescan = async (url: string) => {
    setAnalyzingUrl(url);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const res = await fetch('/api/competitor-spy', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-user-id': user.id }, body: JSON.stringify({ action: 'analyze', url, force: true }) });
    const data = await res.json();
    if (res.ok && data.analysis) { if (!flipCard(url, data.analysis)) setNotice('⚠️ Site returned no usable data. It may block automated access — try a public pricing/review page instead.'); }
    else setNotice('⚠️ ' + (data.error || 'Re-scan failed.'));
    setAnalyzingUrl(null);
  };

  const handleSpy = async (url: string) => {
    setAnalyzingUrl(url);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const res = await fetch('/api/competitor-spy', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-user-id': user.id }, body: JSON.stringify({ action: 'analyze', url }) });
    const data = await res.json();
    if (res.ok && data.analysis) { if (!flipCard(url, data.analysis)) setNotice('⚠️ Site returned no usable data. It may block automated access — try a public pricing/review page instead.'); }
    else setNotice('⚠️ ' + (data.error || 'Analysis failed.'));
    setAnalyzingUrl(null);
  };

  return (
    <div className="p-4 md:p-8 max-w-6xl mx-auto">
      <div className="mb-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900">🕵️ Competitor Spy</h1>
          <p className="text-slate-600 mt-1 text-sm md:text-base">Auto-discover rivals and get brutal teardowns of their pricing and weaknesses.</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <button onClick={loadCompetitors} className="px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-bold rounded-lg transition flex items-center justify-center gap-2">🔄 Refresh List</button>
          <button onClick={handleDiscover} disabled={loadingDiscovery} className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition disabled:opacity-50 shadow flex items-center justify-center gap-2">
            {loadingDiscovery ? <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>Scanning...</> : '🔍 Discover My Rivals'}
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 mb-6 flex flex-col sm:flex-row gap-3">
        <input type="text" value={manualUrl} onChange={(e) => setManualUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleManualAdd()} placeholder="Paste a rival's URL (e.g. competitor.com)" className="flex-1 px-4 py-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
        <button onClick={handleManualAdd} disabled={!manualUrl.trim()} className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold rounded-lg transition disabled:opacity-40">+ Add Rival</button>
      </div>

      {notice && <div className="mb-6 p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg text-sm font-medium">{notice}</div>}

      {competitors.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 md:p-12 text-center">
          <div className="text-5xl md:text-6xl mb-4">🔍</div>
          <h3 className="text-lg md:text-xl font-bold text-slate-900 mb-2">No rivals tracked yet</h3>
          <p className="text-slate-600 max-w-md mx-auto text-sm">Hit <strong>Discover My Rivals</strong> to auto-find them, or paste a competitor URL above.</p>
        </div>
      ) : (
        <div className="space-y-6 md:space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {competitors.map((comp, i) => {
              const isCompleted = (comp.status === 'completed' || hasRealContent(comp.analysis)) && comp.analysis;
              const isAnalyzing = analyzingUrl === comp.url;
              return (
                <div key={i} className="bg-white border border-slate-200 rounded-xl p-4 md:p-5 shadow-sm flex flex-col justify-between">
                  <div>
                    <div className="text-xs font-bold text-slate-400 uppercase mb-1">Rival #{i + 1}</div>
                    <div className="font-semibold text-slate-900 truncate mb-2" title={comp.url}>{comp.name || comp.url}</div>
                    <div className={`text-xs font-bold px-2 py-1 rounded-full w-fit ${isCompleted ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>{isCompleted ? '✅ Spied' : '⏳ Pending'}</div>
                  </div>
                  <div className="mt-4 space-y-2">
                    {isCompleted ? (
                      <>
                        <button onClick={() => handleViewSaved(comp)} className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-lg transition flex items-center justify-center gap-2">📂 View Saved Report</button>
                        <button onClick={() => handleForceRescan(comp.url)} disabled={isAnalyzing} className="w-full py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-lg transition disabled:opacity-50 flex items-center justify-center gap-2">{isAnalyzing ? <div className="w-3 h-3 border-2 border-slate-400 border-t-transparent rounded-full animate-spin"></div> : '🔄 Refresh (re-scan)'}</button>
                      </>
                    ) : (
                      <button onClick={() => handleSpy(comp.url)} disabled={isAnalyzing} className="w-full py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold rounded-lg transition disabled:opacity-50 flex items-center justify-center gap-2">{isAnalyzing ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div> : '🕵️ Spy Now'}</button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {activeReport && (
            <div className="bg-white border-2 border-indigo-100 rounded-xl p-4 md:p-8 shadow-lg animate-in fade-in slide-in-from-bottom-4">
              <div className="flex items-center justify-between mb-4 md:mb-6 border-b border-slate-100 pb-4">
                <h2 className="text-lg md:text-xl font-bold text-slate-900 truncate pr-4">📊 Deep Dive: {activeReport.url}</h2>
                <button onClick={() => setActiveReport(null)} className="text-slate-400 hover:text-slate-600 text-sm flex-shrink-0 px-3 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 transition">Close</button>
              </div>
              {activeReport.data_source === 'search-fallback' && (
                <div className="mb-4 p-2 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg text-xs">📡 Direct site access was blocked — this analysis is built from public articles/reviews.</div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
                <div><h3 className="text-sm font-bold text-indigo-600 uppercase mb-2">💰 Pricing Model</h3><p className="text-slate-700 bg-indigo-50 p-3 rounded-lg text-sm">{activeReport.pricing_summary || 'Not publicly available.'}</p></div>
                <div><h3 className="text-sm font-bold text-indigo-600 uppercase mb-2">🔑 Core Features</h3><ul className="list-disc ml-5 text-slate-700 text-sm space-y-1">{activeReport.core_features?.map((f: string, i: number) => <li key={i}>{f}</li>)}</ul></div>
                <div className="md:col-span-2"><h3 className="text-sm font-bold text-red-600 uppercase mb-2">💣 Fatal Flaws</h3><div className="grid grid-cols-1 md:grid-cols-2 gap-3">{activeReport.fatal_flaws?.map((f: string, i: number) => <div key={i} className="bg-red-50 border border-red-100 p-3 rounded-lg text-sm text-red-800">⚠️ {f}</div>)}</div></div>
                <div className="md:col-span-2 bg-emerald-50 border border-emerald-200 p-4 md:p-5 rounded-xl">
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <h3 className="text-sm font-bold text-emerald-800 uppercase">⚔️ The Kill Shot</h3>
                    <span className="text-[9px] font-bold text-emerald-700 bg-emerald-200 px-2 py-0.5 rounded-full uppercase flex-shrink-0">AI-Generated</span>
                  </div>
                  <p className="text-emerald-900 font-medium text-sm">{activeReport.kill_shot}</p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}