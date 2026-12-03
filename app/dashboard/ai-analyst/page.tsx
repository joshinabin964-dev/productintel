'use client';

import { useState } from 'react';

export default function AIAnalyst() {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingText, setLoadingText] = useState('');
  const [aiAnalysis, setAiAnalysis] = useState<string | null>(null);
  const [findings, setFindings] = useState<any[]>([]);
  const [metrics, setMetrics] = useState<any>(null); // 🔥 NEW: Store raw metrics for UI
  const [aiCached, setAiCached] = useState(false);
  const [error, setError] = useState('');
  const [agreedToTerms, setAgreedToTerms] = useState(false);

  const runAudit = async () => {
    if (!url || !agreedToTerms) return;
    setLoading(true); setAiAnalysis(null); setFindings([]); setMetrics(null); setError('');

    try {
      setLoadingText('Crawling target and fetching PageSpeed metrics...');
      const crawlRes = await fetch('/api/crawl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      const crawlData = await crawlRes.json();
      if (!crawlRes.ok) throw new Error(crawlData.error || 'Crawl failed');

      // 🔥 Save metrics so we can show screenshots and CWV
      setMetrics(crawlData.metrics);

      setLoadingText('AI is analyzing raw metrics...');
      const aiRes = await fetch('/api/ai-analyst', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, metrics: crawlData.metrics }),
      });
      const aiData = await aiRes.json();
      
      if (aiRes.ok) {
        setAiAnalysis(aiData.analysis);
        setFindings(aiData.findings || []);
        setAiCached(aiData.cached || false);
      } else {
        setError(aiData.error || 'AI analysis failed');
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Helper to color-code Core Web Vitals
  const getCWVColor = (value: number, type: 'lcp' | 'cls' | 'inp') => {
    if (type === 'lcp') return value <= 2500 ? 'text-emerald-600' : value <= 4000 ? 'text-amber-600' : 'text-red-600';
    if (type === 'cls') return value <= 0.1 ? 'text-emerald-600' : value <= 0.25 ? 'text-amber-600' : 'text-red-600';
    if (type === 'inp') return value <= 200 ? 'text-emerald-600' : value <= 500 ? 'text-amber-600' : 'text-red-600';
    return 'text-slate-900';
  };

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">AI Analyst</h1>
        <p className="text-slate-600 mt-1">Visual inspection, real performance metrics, and AI-powered executive summary.</p>
      </div>

      <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-6 flex gap-3">
        <svg className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
        <div className="text-sm text-amber-800">
          <span className="font-semibold">Scanner Limitation:</span> This tool analyzes raw server-rendered HTML. It does not execute JavaScript. If your site relies heavily on client-side rendering (like React/Vue), some interactive elements may not be visible to this specific scanner.
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 mb-6">
        <label className="block text-sm font-medium text-slate-700 mb-2">Target URL</label>
        <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://your-website.com" className="w-full px-3.5 py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 mb-4" />
        
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 mb-6">
          <label className="flex items-start gap-3 cursor-pointer">
            <input type="checkbox" checked={agreedToTerms} onChange={(e) => setAgreedToTerms(e.target.checked)} className="mt-1 w-4 h-4" />
            <div className="text-xs text-slate-600">I certify I own or have authorization to test this target.</div>
          </label>
        </div>

        <button onClick={runAudit} disabled={!url || loading || !agreedToTerms} className="w-full bg-slate-900 text-white font-medium py-3 rounded-lg disabled:opacity-50">
          {loading ? 'Processing...' : 'Run AI Audit'}
        </button>
        {error && <div className="mt-4 p-3 bg-red-50 text-red-700 rounded-lg text-sm">{error}</div>}
      </div>

      {loading && (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
          <div className="w-10 h-10 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <div className="text-sm text-slate-600">{loadingText}</div>
        </div>
      )}

      {/* 🔥 VISUAL & PERFORMANCE INSPECTION (NEW) */}
      {metrics && (
        <div className="space-y-6 mb-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Desktop Screenshot */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Desktop Inspection</h3>
                <span className="text-[10px] uppercase font-bold text-slate-500">1024px</span>
              </div>
              <div className="aspect-video bg-slate-100 flex items-center justify-center">
                <img 
                  src={`https://image.thum.io/get/width/1024/crop/768/noanimate/${encodeURIComponent(url)}`} 
                  alt="Desktop Screenshot" 
                  className="w-full h-full object-cover"
                  loading="lazy"
                />
              </div>
            </div>

            {/* Mobile Screenshot */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Mobile Inspection</h3>
                <span className="text-[10px] uppercase font-bold text-slate-500">375px</span>
              </div>
              <div className="aspect-[9/16] max-h-[400px] bg-slate-100 flex items-center justify-center mx-auto w-full max-w-[250px] rounded-b-xl border-x border-b border-slate-200">
                <img 
                  src={`https://image.thum.io/get/width/375/crop/812/noanimate/${encodeURIComponent(url)}`} 
                  alt="Mobile Screenshot" 
                  className="w-full h-full object-cover"
                  loading="lazy"
                />
              </div>
            </div>
          </div>

          {/* Core Web Vitals */}
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900">Real Performance Metrics (Google PageSpeed)</h3>
              {metrics.lighthouseScore > 0 && (
                <span className={`px-3 py-1 rounded-full text-xs font-bold border ${
                  metrics.lighthouseScore >= 90 ? 'bg-emerald-100 text-emerald-800 border-emerald-200' :
                  metrics.lighthouseScore >= 50 ? 'bg-amber-100 text-amber-800 border-amber-200' :
                  'bg-red-100 text-red-800 border-red-200'
                }`}>
                  Accessibility Score: {metrics.lighthouseScore}/100
                </span>
              )}
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 bg-slate-50 rounded-lg border border-slate-100">
                <div className="text-xs text-slate-500 uppercase font-bold mb-1">Largest Contentful Paint (LCP)</div>
                <div className={`text-2xl font-bold ${getCWVColor(metrics.coreWebVitals?.lcp || 0, 'lcp')}`}>
                  {metrics.coreWebVitals?.lcp ? `${(metrics.coreWebVitals.lcp / 1000).toFixed(1)}s` : 'N/A'}
                </div>
                <div className="text-[10px] text-slate-400 mt-1">Target: &lt; 2.5s</div>
              </div>
              <div className="p-4 bg-slate-50 rounded-lg border border-slate-100">
                <div className="text-xs text-slate-500 uppercase font-bold mb-1">Cumulative Layout Shift (CLS)</div>
                <div className={`text-2xl font-bold ${getCWVColor(metrics.coreWebVitals?.cls || 0, 'cls')}`}>
                  {metrics.coreWebVitals?.cls ? metrics.coreWebVitals.cls.toFixed(2) : 'N/A'}
                </div>
                <div className="text-[10px] text-slate-400 mt-1">Target: &lt; 0.1</div>
              </div>
              <div className="p-4 bg-slate-50 rounded-lg border border-slate-100">
                <div className="text-xs text-slate-500 uppercase font-bold mb-1">Interaction to Next Paint (INP)</div>
                <div className={`text-2xl font-bold ${getCWVColor(metrics.coreWebVitals?.inp || 0, 'inp')}`}>
                  {metrics.coreWebVitals?.inp ? `${metrics.coreWebVitals.inp}ms` : 'N/A'}
                </div>
                <div className="text-[10px] text-slate-400 mt-1">Target: &lt; 200ms</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* AI RESULTS */}
      {aiAnalysis && (
        <div className="space-y-6">
          <div className="bg-gradient-to-br from-indigo-50 to-purple-50 border border-indigo-200 rounded-xl p-6">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-slate-900">AI Executive Summary</h3>
              {aiCached && <span className="px-2 py-1 bg-emerald-100 text-emerald-700 text-xs rounded">Cached</span>}
            </div>
            <div className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">{aiAnalysis}</div>
          </div>

          {findings.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-lg font-bold text-slate-900 mb-4">AI-Generated Findings ({findings.length})</h3>
              <div className="space-y-3">
                {findings.map((f, i) => (
                  <div key={i} className="border border-slate-100 rounded-lg p-4">
                    <div className="flex items-center gap-2 mb-2">
                      <span className={`px-2 py-0.5 rounded text-xs font-bold text-white ${f.severity === 'Critical' ? 'bg-red-500' : f.severity === 'Major' ? 'bg-orange-500' : 'bg-blue-500'}`}>{f.severity}</span>
                      <h4 className="font-semibold text-slate-900">{f.title}</h4>
                    </div>
                    <p className="text-sm text-slate-600 mb-2">{f.description}</p>
                    <div className="text-xs text-slate-500 bg-slate-50 p-2 rounded"><strong>Fix:</strong> {f.fix}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}