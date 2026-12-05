'use client';
import { useState } from 'react';

export default function AIAnalyst() {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingText, setLoadingText] = useState('');
  const [report, setReport] = useState<any>(null); 
  const [metrics, setMetrics] = useState<any>(null); 
  const [error, setError] = useState('');
  const [agreedToTerms, setAgreedToTerms] = useState(false);

  const runAudit = async () => {
    if (!url || !agreedToTerms) return;
    setLoading(true); setReport(null); setMetrics(null); setError('');

    try {
      setLoadingText('Crawling target and fetching PageSpeed metrics...');
      const crawlRes = await fetch('/api/crawl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      const crawlData = await crawlRes.json();
      if (!crawlRes.ok) throw new Error(crawlData.error || 'Crawl failed');

      setLoadingText('AI Agent is performing 5-Pillar Deep Analysis...');
      const aiRes = await fetch('/api/ai-analyst', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, metrics: crawlData.metrics }),
      });
      
      const aiData = await aiRes.json();
      
      if (!aiRes.ok) {
        throw new Error(aiData.error || `Server error: ${aiRes.status}`);
      }

      if (aiData.report) {
        setReport(aiData.report);
        setMetrics(aiData.metrics); 
      } else {
        throw new Error('AI returned empty data.');
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // 🔥 DOWNLOAD PDF FUNCTION (Includes Visuals, Pillars, Verifier)
  const handlePrint = () => {
    const m = metrics || {};
    const cwv = m.coreWebVitals || {};
    const lcp = cwv.lcp ? (cwv.lcp / 1000).toFixed(1) + 's' : 'N/A';
    const cls = cwv.cls ? cwv.cls.toFixed(2) : 'N/A';
    const inp = cwv.inp ? cwv.inp + 'ms' : 'N/A';

    const getCWVColor = (val: number, type: string) => {
      if (type === 'lcp') return val <= 2500 ? '#10b981' : val <= 4000 ? '#f59e0b' : '#ef4444';
      if (type === 'cls') return val <= 0.1 ? '#10b981' : val <= 0.25 ? '#f59e0b' : '#ef4444';
      if (type === 'inp') return val <= 200 ? '#10b981' : val <= 500 ? '#f59e0b' : '#ef4444';
      return '#0f172a';
    };

    const printContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>AI Audit Report - ${url}</title>
        <style>
          body { font-family: -apple-system, sans-serif; color: #0f172a; padding: 40px; line-height: 1.6; margin: 0; }
          .header { border-bottom: 3px solid #4f46e5; padding-bottom: 20px; margin-bottom: 30px; display: flex; justify-content: space-between; align-items: flex-end; }
          .header h1 { margin: 0; font-size: 32px; }
          .header .url { margin: 8px 0 0; color: #4f46e5; font-family: monospace; }
          .meta { text-align: right; }
          .meta .brand { font-size: 22px; font-weight: bold; color: #4f46e5; }
          .meta .date { font-size: 12px; color: #64748b; margin-top: 5px; }
          .score-box { background: #0f172a; color: white; padding: 20px; border-radius: 12px; margin-bottom: 30px; display: flex; justify-content: space-between; align-items: center; }
          .score-box h2 { margin: 0; font-size: 20px; }
          .score-box .score { font-size: 48px; font-weight: bold; }
          h3 { font-size: 20px; margin-top: 30px; margin-bottom: 15px; border-left: 4px solid #4f46e5; padding-left: 12px; }
          
          .screenshots { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 20px; }
          .shot-card { border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; }
          .shot-header { background: #f1f5f9; padding: 10px; font-size: 12px; font-weight: bold; display: flex; justify-content: space-between; }
          .shot-img { width: 100%; height: auto; display: block; }
          
          .metrics-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 15px; margin-bottom: 30px; }
          .metric-card { background: #f8fafc; padding: 15px; border-radius: 8px; border: 1px solid #e2e8f0; }
          .metric-label { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: bold; margin-bottom: 5px; }
          .metric-value { font-size: 24px; font-weight: bold; }
          
          .pillars-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 15px; margin-bottom: 30px; }
          .pillar-card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 15px; }
          .pillar-header { display: flex; justify-content: space-between; margin-bottom: 10px; font-weight: bold; }
          .badge { padding: 2px 8px; border-radius: 12px; font-size: 11px; font-weight: bold; }
          .bg-green { background: #dcfce7; color: #166534; }
          .bg-amber { background: #fef3c7; color: #92400e; }
          .bg-red { background: #fee2e2; color: #991b1b; }
          
          .roadmap { display: grid; grid-template-columns: repeat(3, 1fr); gap: 15px; margin-bottom: 30px; }
          .roadmap-card { padding: 15px; border-radius: 8px; border: 1px solid #e2e8f0; }
          .roadmap-title { font-size: 12px; font-weight: bold; text-transform: uppercase; margin-bottom: 8px; }
          
          .finding { border: 1px solid #e2e8f0; border-radius: 8px; padding: 15px; margin-bottom: 12px; page-break-inside: avoid; }
          .finding-header { display: flex; justify-content: space-between; margin-bottom: 8px; }
          .evidence { background: #f1f5f9; padding: 8px; border-radius: 4px; font-size: 12px; font-family: monospace; margin-top: 8px; border-left: 3px solid #4f46e5; }
          
          .footer { margin-top: 50px; text-align: center; font-size: 10px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 20px; }
          @media print { @page { margin: 1.5cm; size: A4; } }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h1>AI Audit Report</h1>
            <div class="url">${url}</div>
          </div>
          <div class="meta">
            <div class="brand">ProductIntel</div>
            <div class="date">${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</div>
          </div>
        </div>

        <div class="score-box">
          <div>
            <h2>Overall Health Score</h2>
            <p style="margin: 5px 0 0; opacity: 0.8; font-size: 14px;">${report.executive_summary}</p>
          </div>
          <div class="score">${report.overall_score}<span style="font-size: 16px; opacity: 0.6; margin-left: 5px;">/100</span></div>
        </div>

        <h3>Visual Audit & Performance Evidence</h3>
        <div class="screenshots">
          ${m.pageScreenshotDesktop ? `<div class="shot-card"><div class="shot-header">Desktop (1024px)</div><img class="shot-img" src="${m.pageScreenshotDesktop}" /></div>` : ''}
          ${m.pageScreenshotMobile ? `<div class="shot-card"><div class="shot-header">Mobile (375px)</div><img class="shot-img" src="${m.pageScreenshotMobile}" /></div>` : ''}
        </div>

        <div class="metrics-grid">
          <div class="metric-card"><div class="metric-label">LCP (Loading)</div><div class="metric-value" style="color: ${getCWVColor(cwv.lcp||0, 'lcp')}">${lcp}</div></div>
          <div class="metric-card"><div class="metric-label">CLS (Stability)</div><div class="metric-value" style="color: ${getCWVColor(cwv.cls||0, 'cls')}">${cls}</div></div>
          <div class="metric-card"><div class="metric-label">INP (Responsiveness)</div><div class="metric-value" style="color: ${getCWVColor(cwv.inp||0, 'inp')}">${inp}</div></div>
          <div class="metric-card"><div class="metric-label">Accessibility</div><div class="metric-value">${m.lighthouseScore || 'N/A'}</div></div>
        </div>

        <h3>5-Pillar Deep Analysis</h3>
        <div class="pillars-grid">
          ${report.pillars?.map((p: any) => `
            <div class="pillar-card">
              <div class="pillar-header">
                <span>${p.name}</span>
                <span class="badge ${p.score >= 90 ? 'bg-green' : p.score >= 70 ? 'bg-amber' : 'bg-red'}">${p.score}/100</span>
              </div>
              <p style="font-size: 13px; color: #475569; margin: 0;">${p.analysis}</p>
            </div>
          `).join('')}
        </div>

        <h3>Strategic 30-60-90 Day Roadmap</h3>
        <div class="roadmap">
          <div class="roadmap-card" style="background: #eef2ff;"><div class="roadmap-title" style="color: #4338ca;">Next 30 Days</div><p style="font-size: 13px; margin: 0;">${report.roadmap?.['30_days']}</p></div>
          <div class="roadmap-card" style="background: #faf5ff;"><div class="roadmap-title" style="color: #7e22ce;">Next 60 Days</div><p style="font-size: 13px; margin: 0;">${report.roadmap?.['60_days']}</p></div>
          <div class="roadmap-card" style="background: #ecfdf5;"><div class="roadmap-title" style="color: #047857;">Next 90 Days</div><p style="font-size: 13px; margin: 0;">${report.roadmap?.['90_days']}</p></div>
        </div>

        <h3>Verifier Department Results</h3>
        ${report.verified_findings?.map((f: any) => `
          <div class="finding">
            <div class="finding-header">
              <strong>${f.title}</strong>
              <span class="badge ${f.status === 'VERIFIED' ? 'bg-green' : f.status === 'FALSE_POSITIVE' ? 'bg-red' : 'bg-amber'}">${f.status}</span>
            </div>
            <p style="font-size: 13px; margin: 5px 0;">${f.decision_explanation}</p>
            ${f.evidence ? `<div class="evidence">Evidence: ${f.evidence}</div>` : ''}
            <div style="display: flex; justify-content: space-between; font-size: 11px; margin-top: 8px; color: #64748b;">
              <span>V-Score: <strong style="color: #0f172a;">${f.v_score}</strong></span>
              <span>Severity: <strong style="color: #0f172a;">${f.validated_severity || f.original_severity}</strong></span>
            </div>
          </div>
        `).join('')}

        <div class="footer">Confidential report generated by ProductIntel AI Analyst Engine.</div>
        <script>window.onload = function() { setTimeout(function() { window.print(); }, 500); }</script>
      </body>
      </html>
    `;

    const printWindow = window.open('', '_blank');
    if (printWindow) {
      printWindow.document.write(printContent);
      printWindow.document.close();
    }
  };

  const getScoreColor = (score: number) => {
    if (score >= 90) return 'text-emerald-600 bg-emerald-50 border-emerald-200';
    if (score >= 70) return 'text-amber-600 bg-amber-50 border-amber-200';
    return 'text-red-600 bg-red-50 border-red-200';
  };

  const getCWVColor = (value: number, type: 'lcp' | 'cls' | 'inp') => {
    if (type === 'lcp') return value <= 2500 ? 'text-emerald-600' : value <= 4000 ? 'text-amber-600' : 'text-red-600';
    if (type === 'cls') return value <= 0.1 ? 'text-emerald-600' : value <= 0.25 ? 'text-amber-600' : 'text-red-600';
    if (type === 'inp') return value <= 200 ? 'text-emerald-600' : value <= 500 ? 'text-amber-600' : 'text-red-600';
    return 'text-slate-900';
  };

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">AI Analyst Engine</h1>
        <p className="text-slate-600 mt-1">Advanced 5-Pillar Deep Analysis powered by 1,000-Persona Swarm.</p>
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

        <button onClick={runAudit} disabled={!url || loading || !agreedToTerms} className="w-full bg-slate-900 text-white font-medium py-3 rounded-lg disabled:opacity-50 hover:bg-slate-800 transition">
          {loading ? 'Processing...' : 'Run Advanced AI Audit'}
        </button>
        {error && <div className="mt-4 p-3 bg-red-50 text-red-700 rounded-lg text-sm font-bold">{error}</div>}
      </div>

      {loading && (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
          <div className="w-10 h-10 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <div className="text-sm text-slate-600">{loadingText}</div>
        </div>
      )}

      {report && (
        <div className="space-y-6">
          {/* 🔥 DOWNLOAD BUTTON */}
          <button onClick={handlePrint} className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 rounded-xl flex items-center justify-center gap-2 transition shadow-lg">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
            Download Full PDF Report (Visuals + Pillars + Verifier)
          </button>

          {/* Executive Summary */}
          <div className="bg-gradient-to-r from-slate-900 to-indigo-900 rounded-xl p-6 text-white flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold mb-1">Overall Health Score</h2>
              <p className="text-indigo-200 text-sm">{report.executive_summary}</p>
            </div>
            <div className="text-center">
              <div className="text-5xl font-bold">{report.overall_score}</div>
              <div className="text-xs text-indigo-300 uppercase tracking-wider mt-1">out of 100</div>
            </div>
          </div>

          {/* 🔥 VISUAL AUDIT SECTION */}
          {metrics && (metrics.pageScreenshotDesktop || metrics.pageScreenshotMobile || metrics.coreWebVitals) && (
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
                <svg className="w-5 h-5 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
                Visual Audit & Performance Evidence
              </h3>

              {(metrics.pageScreenshotDesktop || metrics.pageScreenshotMobile) && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
                  {metrics.pageScreenshotDesktop && (
                    <div className="border border-slate-200 rounded-lg overflow-hidden">
                      <div className="bg-slate-100 px-4 py-2 border-b border-slate-200 flex items-center gap-2">
                        <div className="flex gap-1.5">
                          <div className="w-3 h-3 rounded-full bg-red-400"></div>
                          <div className="w-3 h-3 rounded-full bg-amber-400"></div>
                          <div className="w-3 h-3 rounded-full bg-emerald-400"></div>
                        </div>
                        <span className="text-xs font-bold text-slate-600 ml-2">Desktop (1024px)</span>
                      </div>
                      <img src={metrics.pageScreenshotDesktop} alt="Desktop" className="w-full h-auto" />
                    </div>
                  )}
                  {metrics.pageScreenshotMobile && (
                    <div className="border border-slate-200 rounded-lg overflow-hidden max-w-[280px] mx-auto">
                      <div className="bg-slate-100 px-4 py-2 border-b border-slate-200 flex items-center gap-2">
                        <div className="flex gap-1.5">
                          <div className="w-3 h-3 rounded-full bg-red-400"></div>
                          <div className="w-3 h-3 rounded-full bg-amber-400"></div>
                          <div className="w-3 h-3 rounded-full bg-emerald-400"></div>
                        </div>
                        <span className="text-xs font-bold text-slate-600 ml-2">Mobile (375px)</span>
                      </div>
                      <img src={metrics.pageScreenshotMobile} alt="Mobile" className="w-full h-auto" />
                    </div>
                  )}
                </div>
              )}

              {metrics.coreWebVitals && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                    <div className="text-xs text-slate-500 uppercase font-bold mb-1">LCP (Loading)</div>
                    <div className={`text-2xl font-bold ${getCWVColor(metrics.coreWebVitals.lcp || 0, 'lcp')}`}>
                      {metrics.coreWebVitals.lcp ? `${(metrics.coreWebVitals.lcp / 1000).toFixed(1)}s` : 'N/A'}
                    </div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                    <div className="text-xs text-slate-500 uppercase font-bold mb-1">CLS (Stability)</div>
                    <div className={`text-2xl font-bold ${getCWVColor(metrics.coreWebVitals.cls || 0, 'cls')}`}>
                      {metrics.coreWebVitals.cls ? metrics.coreWebVitals.cls.toFixed(2) : 'N/A'}
                    </div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                    <div className="text-xs text-slate-500 uppercase font-bold mb-1">INP (Responsiveness)</div>
                    <div className={`text-2xl font-bold ${getCWVColor(metrics.coreWebVitals.inp || 0, 'inp')}`}>
                      {metrics.coreWebVitals.inp ? `${metrics.coreWebVitals.inp}ms` : 'N/A'}
                    </div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                    <div className="text-xs text-slate-500 uppercase font-bold mb-1">Accessibility</div>
                    <div className="text-2xl font-bold text-indigo-600">
                      {metrics.lighthouseScore || 'N/A'}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 5 Pillars */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {report.pillars?.map((pillar: any, index: number) => (
              <div key={index} className="bg-white border border-slate-200 rounded-xl p-5 hover:shadow-md transition">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-bold text-slate-900">{pillar.name}</h3>
                  <span className={`px-2.5 py-1 rounded-full text-xs font-bold border ${getScoreColor(pillar.score)}`}>{pillar.score}/100</span>
                </div>
                <p className="text-sm text-slate-600 mb-4 line-clamp-3">{pillar.analysis}</p>
                {pillar.findings && pillar.findings.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-slate-400 uppercase">Top Issues</div>
                    {pillar.findings.slice(0, 2).map((f: any, i: number) => (
                      <div key={i} className="text-xs bg-slate-50 p-2 rounded border border-slate-100">
                        <span className={`font-bold ${f.severity === 'Critical' ? 'text-red-600' : f.severity === 'Major' ? 'text-amber-600' : 'text-blue-600'}`}>[{f.severity}]</span> {f.title}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Roadmap */}
          {report.roadmap && (
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-lg font-bold text-slate-900 mb-4">Strategic 30-60-90 Day Roadmap</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-indigo-50 border border-indigo-100 rounded-lg p-4">
                  <div className="text-xs font-bold text-indigo-700 uppercase mb-2">Next 30 Days</div>
                  <p className="text-sm text-slate-700">{report.roadmap['30_days']}</p>
                </div>
                <div className="bg-purple-50 border border-purple-100 rounded-lg p-4">
                  <div className="text-xs font-bold text-purple-700 uppercase mb-2">Next 60 Days</div>
                  <p className="text-sm text-slate-700">{report.roadmap['60_days']}</p>
                </div>
                <div className="bg-emerald-50 border border-emerald-100 rounded-lg p-4">
                  <div className="text-xs font-bold text-emerald-700 uppercase mb-2">Next 90 Days</div>
                  <p className="text-sm text-slate-700">{report.roadmap['90_days']}</p>
                </div>
              </div>
            </div>
          )}

          {/* Verifier Department */}
          {report.verified_findings && report.verified_findings.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 mt-6">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-10 h-10 bg-indigo-100 rounded-lg flex items-center justify-center">
                  <svg className="w-6 h-6 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"/></svg>
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Verifier Department Results</h3>
                  <p className="text-sm text-slate-500">Findings validated by the 100-persona QA swarm.</p>
                </div>
              </div>
              <div className="space-y-4">
                {report.verified_findings.map((finding: any, index: number) => {
                  const getStatusColor = (status: string) => {
                    if (status === 'VERIFIED') return 'bg-emerald-100 text-emerald-800 border-emerald-200';
                    if (status === 'FALSE_POSITIVE') return 'bg-red-100 text-red-800 border-red-200';
                    if (status === 'DUPLICATE') return 'bg-slate-100 text-slate-800 border-slate-200';
                    return 'bg-amber-100 text-amber-800 border-amber-200';
                  };
                  const getScoreColor = (score: number) => score >= 80 ? 'text-emerald-600' : score >= 60 ? 'text-amber-600' : 'text-red-600';

                  return (
                    <div key={index} className="border border-slate-200 rounded-lg p-4 hover:shadow-sm transition">
                      <div className="flex items-start justify-between mb-2">
                        <div className="flex items-center gap-2">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${getStatusColor(finding.status)}`}>{finding.status.replace('_', ' ')}</span>
                          <span className="text-xs text-slate-500">Dept: {finding.department}</span>
                        </div>
                        <div className="text-right">
                          <div className={`text-lg font-bold ${getScoreColor(finding.v_score)}`}>{finding.v_score}</div>
                          <div className="text-[10px] text-slate-400 uppercase">V-Score</div>
                        </div>
                      </div>
                      <h4 className="font-semibold text-slate-900 mb-1">{finding.title}</h4>
                      <p className="text-sm text-slate-600 mb-3">{finding.decision_explanation}</p>
                      {finding.evidence && (
                        <div className="bg-slate-50 p-2 rounded text-xs font-mono text-slate-700 border-l-2 border-indigo-500 mb-3">Evidence: {finding.evidence}</div>
                      )}
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex gap-1 flex-wrap">
                          {finding.verifier_personas?.slice(0, 3).map((p: string, i: number) => (
                            <span key={i} className="bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded border border-indigo-100">{p}</span>
                          ))}
                          {finding.verifier_personas?.length > 3 && <span className="text-slate-400 px-1">+{finding.verifier_personas.length - 3} more</span>}
                        </div>
                        <div className="text-slate-500">Severity: <span className="font-bold text-slate-900">{finding.validated_severity || finding.original_severity}</span></div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}