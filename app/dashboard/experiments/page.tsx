'use client';
import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';

const BUSINESS_TYPES = [
  { value: '', label: 'Auto-detect from the page' },
  { value: 'hotel', label: 'Hotel / Resort' },
  { value: 'clinic', label: 'Clinic / Health' },
  { value: 'restaurant', label: 'Restaurant / Cafe' },
  { value: 'shop', label: 'Shop (sells products online)' },
  { value: 'blog', label: 'Blog / Content' },
  { value: 'service', label: 'Service business' },
  { value: 'portfolio', label: 'Portfolio' },
  { value: 'education', label: 'School / University' },
  { value: 'entertainment', label: 'Gaming / Arcade / Venue' },
  { value: 'coworking', label: 'Coworking / Office' },
  { value: 'other', label: 'Other' },
];

export default function GrowthEngine() {
  const [url, setUrl] = useState('');
  const [businessType, setBusinessType] = useState('');
  const [strategy, setStrategy] = useState<any>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAllIssues, setShowAllIssues] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [scanned, setScanned] = useState(false);
  const [pastedText, setPastedText] = useState('');
  const [pasting, setPasting] = useState(false);
  const [dismissedHint, setDismissedHint] = useState(false); // 🔥 FIX #5: let user close the hint

  useEffect(() => {
    const fetchOnboarding = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase.from('onboarding').select('product_url').eq('user_id', user.id).single();
      if (data?.product_url) setUrl(data.product_url);
    };
    fetchOnboarding();
  }, []);

  const runScan = async (payload: any) => {
    setGenerating(true); setError(null);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const res = await fetch('/api/growth-engine', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-user-id': user.id }, body: JSON.stringify(payload) });
    const data = await res.json();
    setScanned(true);
    if (res.ok) setStrategy(data); else setError(data.error || 'Generation failed. Check the URL and try again.');
    setGenerating(false);
  };
  const handleGenerate = async () => { if (!url.trim()) { setError('Please enter a website URL'); return; } await runScan({ url: url.trim(), businessType }); };
  const handlePaste = async () => { if (!pastedText.trim()) { setError('Paste your homepage text first.'); return; } setPasting(true); await runScan({ pastedText, businessType }); setPasting(false); };
  const handleCopy = (text: string, index: number) => { navigator.clipboard.writeText(text); setCopiedIndex(index); setTimeout(() => setCopiedIndex(null), 2000); };

  // 🔥 FIX #5: re-run with a different business type from the hint banner
  const handleHintChangeType = (newType: string) => {
    setBusinessType(newType);
    setDismissedHint(true);
    const payload = strategy?.mode === 'pasted' ? { pastedText, businessType: newType } : { url: url.trim(), businessType: newType };
    runScan(payload);
  };

  const renderDebug = (d: any) => d ? (
    <div className="bg-slate-900 text-emerald-400 font-mono text-xs p-4 rounded-lg mb-6 whitespace-pre-wrap">
      <div className="text-emerald-300 font-bold mb-2">🔧 DEBUG (ADMIN) — Status: {d.status || 'n/a'}</div>
      <div>Reader used: {d.reader || d.source || 'none'}</div>
      <div>Error: {d.error || 'none'}</div>
      <div>Business type: {d.siteType || 'n/a'} {d.userChoice ? `(user chose ${d.userChoice})` : d.detectedType ? `(auto-detected ${d.detectedType}, confidence: ${d.detectedConfidence?.toFixed(2)})` : ''}</div>
      <div>Footer visible in text: {d.footerStatus || 'could not check'}</div>
      {typeof d.charsRead === 'number' && <div>Chars read: {d.charsRead} / total {d.totalChars ?? '?'} {d.truncated ? '(TRUNCATED)' : ''}</div>}
      {d.last300 && <div className="mt-1 text-slate-400">Last 300: {d.last300}</div>}
      {d.titleRead !== undefined && <div>Title: {d.titleRead}</div>}
      {d.metaRead !== undefined && <div>Meta: {d.metaRead}</div>}
      {d.h1Read !== undefined && <div>H1: {d.h1Read}</div>}
      {d.brand !== undefined && <div>Brand: {d.brand || '(none)'}</div>}
      {d.topic !== undefined && <div>Topic: {d.topic || '(none)'}</div>}
    </div>
  ) : null;

  if (!scanned) {
    return (
      <div className="p-6 md:p-8 max-w-4xl mx-auto text-center">
        <div className="bg-white border border-slate-200 rounded-2xl p-12 shadow-sm">
          <div className="text-6xl mb-4">🎯</div>
          <h1 className="text-2xl font-bold text-slate-900 mb-2">Get Your Top Fixes</h1>
          <p className="text-slate-600 max-w-lg mx-auto mb-8">Paste any website URL, pick the business type, and we'll scan it for the highest-impact fixes — plain English, ready to copy.</p>
          <div className="max-w-xl mx-auto space-y-4 text-left">
            <div>
              <label className="text-xs font-bold text-slate-500 uppercase mb-1 block">Website URL</label>
              <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://your-website.com" className="w-full px-4 py-3 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-500 uppercase mb-1 block">Business type</label>
              <select value={businessType} onChange={(e) => setBusinessType(e.target.value)} className="w-full px-4 py-3 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20">
                {BUSINESS_TYPES.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            {error && <p className="text-red-600 text-sm">{error}</p>}
            <button onClick={handleGenerate} disabled={generating} className="w-full px-8 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition disabled:opacity-50 shadow-lg flex items-center justify-center gap-2">{generating ? 'Scanning...' : '🔍 Find My Top Fixes'}</button>
          </div>
        </div>
      </div>
    );
  }

  if (!strategy?.fixes || strategy.fixes.length === 0) {
    const blocked = strategy?.blocked; const rateLimited = strategy?.rate_limited;
    return (
      <div className="p-6 md:p-8 max-w-3xl mx-auto">
        {renderDebug(strategy?.debug)}
        <div className="bg-white border border-slate-200 rounded-2xl p-10 shadow-sm text-center">
          <div className="text-6xl mb-4">{blocked ? '🛡️' : rateLimited ? '⏳' : strategy?.read_failed ? '🔌' : '✅'}</div>
          <h1 className="text-2xl font-bold text-slate-900 mb-2">{blocked ? 'This site is bot-protected' : rateLimited ? 'Slow down a moment' : strategy?.read_failed ? 'Could not read this site' : 'No critical issues found'}</h1>
          <p className="text-slate-600 max-w-lg mx-auto mb-6">{strategy?.message || 'Your site looks healthy on the checks we can run.'}</p>
          {(blocked || rateLimited || strategy?.read_failed) && (
            <div className="text-left bg-slate-50 border border-slate-200 rounded-xl p-5 mb-6">
              <label className="text-xs font-bold text-slate-500 uppercase mb-2 block">Paste your page text instead</label>
              <textarea value={pastedText} onChange={(e) => setPastedText(e.target.value)} rows={8} placeholder="Copy the visible text of your homepage (headings, button labels, footer) and paste it here. We'll run the checks on this text." className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
              <button onClick={handlePaste} disabled={pasting} className="mt-3 px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold rounded-lg transition disabled:opacity-50">{pasting ? 'Checking...' : 'Run checks on pasted text'}</button>
            </div>
          )}
          <button onClick={() => { setScanned(false); setStrategy(null); setError(null); setPastedText(''); setDismissedHint(false); }} className="px-8 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition shadow-lg">↺ Try again</button>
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
          <h1 className="text-2xl font-bold text-slate-900">🎯 Top Fixes</h1>
          <p className="text-slate-600 mt-1">For <span className="font-mono text-sm">{strategy.mode === 'pasted' ? 'pasted text' : url}</span> · <span className="font-semibold">{strategy.site_type}</span></p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-[10px] font-mono text-slate-400 bg-slate-100 px-2 py-1 rounded">{strategy.engine_version || 'v27-defining-gate'}</span>
          <button onClick={() => { setScanned(false); setStrategy(null); setError(null); setPastedText(''); setDismissedHint(false); }} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold rounded-lg transition">↺ New Scan</button>
        </div>
      </div>

      {/* 🔥 FIX #5: blog-vs-service hint banner. Shows when user picked blog but page reads like a service. */}
      {strategy.service_hint && !dismissedHint && (
        <div className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-xl flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="text-2xl">💡</div>
            <div>
              <div className="text-sm font-bold text-amber-900">This looks like a Service business</div>
              <div className="text-xs text-amber-800 mt-0.5">The page mentions pricing, "I fix", "get started", or similar service signals — but you scanned it as <b>Blog</b>. Switching type may surface more relevant fixes.</div>
            </div>
          </div>
          <div className="flex gap-2 flex-shrink-0">
            <button onClick={() => handleHintChangeType('service')} className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-lg transition">Change to Service</button>
            <button onClick={() => setDismissedHint(true)} className="px-3 py-1.5 bg-white hover:bg-slate-100 text-amber-900 text-xs font-bold rounded-lg border border-amber-200 transition">Dismiss</button>
          </div>
        </div>
      )}

      {renderDebug(strategy.debug)}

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
                  {fix.sources.map((source: string) => (<span key={source} className="text-[10px] font-bold bg-indigo-100 text-indigo-700 px-2 py-1 rounded-full uppercase">{source}</span>))}
                </div>
                <span className="text-[10px] text-slate-400 font-medium">{fix.confidence ?? '?'} {fix.confidence === 1 ? 'source agrees' : 'sources agree'}</span>
              </div>
            </div>

            <div className="bg-amber-50 rounded-lg p-4 mb-4 border border-amber-100">
              <div className="text-xs font-bold text-amber-800 mb-2 uppercase flex items-center gap-1"><span>💡</span> Why this matters to your business</div>
              <p className="text-sm text-amber-900 font-medium">{fix.before}</p>
            </div>

            <div className="bg-slate-50 rounded-lg p-4 mb-4 border border-slate-100">
              <div className="text-xs font-bold text-slate-500 mb-2 uppercase">Evidence from your page</div>
              <ul className="space-y-2">
                {fix.evidence.map((quote: string, j: number) => (<li key={j} className="text-sm text-slate-700 flex gap-2"><span className="text-slate-400 mt-1">•</span> {quote}</li>))}
              </ul>
              {fix.psUrl && (
                <a href={fix.psUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 mt-3 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg transition">🔍 Check this on Google PageSpeed</a>
              )}
            </div>

            <div className="bg-emerald-50 rounded-lg p-4 border border-emerald-100">
              <div className="text-xs font-bold text-emerald-700 mb-1 uppercase flex items-center gap-1"><span>✅</span> What to do next</div>
              <p className="text-sm font-bold text-emerald-900">{fix.after}</p>
            </div>

            {fix.after.includes('[') && (<p className="text-[10px] text-amber-600 mt-3 flex items-center gap-1 font-medium">⚠️ Replace any [BRACKETED] text with your real data before publishing.</p>)}

            {fix.copy_ready && (
              <div className="mt-4 bg-slate-900 rounded-lg p-4 border border-slate-700 relative">
                <div className="text-xs font-bold text-slate-400 mb-2 uppercase flex items-center gap-1"><span>📋</span> Ready-to-copy fix</div>
                <div className="text-sm font-mono text-emerald-400 break-words pr-10">{fix.copy_ready}</div>
                <button onClick={() => handleCopy(fix.copy_ready, i)} className="absolute top-4 right-4 p-2 bg-slate-700 hover:bg-slate-600 text-white rounded transition flex items-center justify-center" title="Copy to clipboard">
                  {copiedIndex === i ? <span className="text-xs font-bold text-emerald-400">Copied!</span> : <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>}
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
          <button onClick={() => setShowAllIssues(!showAllIssues)} className="w-full py-3 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-bold rounded-lg transition flex items-center justify-center gap-2 shadow-sm">
            {showAllIssues ? 'Hide additional issues' : `See all issues (${otherFixes.length})`}
            <svg className={`w-4 h-4 transition-transform ${showAllIssues ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" /></svg>
          </button>
          {showAllIssues && (
            <div className="mt-4 space-y-4">
              {otherFixes.map((fix: any, i: number) => (
                <div key={i} className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm opacity-90">
                  <div className="flex items-start justify-between mb-4">
                    <div><div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Additional Issue</div><h3 className="text-lg font-bold text-slate-900">{fix.title}</h3></div>
                    <div className="flex gap-1 flex-wrap justify-end">{fix.sources.map((source: string) => (<span key={source} className="text-[10px] font-bold bg-slate-100 text-slate-600 px-2 py-1 rounded-full uppercase">{source}</span>))}</div>
                  </div>
                  <div className="bg-slate-50 rounded-lg p-4 mb-4 border border-slate-100"><div className="text-xs font-bold text-slate-500 mb-2 uppercase">The Problem</div><p className="text-sm text-slate-700">{fix.before}</p></div>
                  <div className="bg-emerald-50 rounded-lg p-4 border border-emerald-100"><div className="text-xs font-bold text-emerald-700 mb-1 uppercase">The Fix</div><p className="text-sm font-bold text-emerald-900">{fix.after}</p></div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}