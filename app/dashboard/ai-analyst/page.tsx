'use client';
import { useState } from 'react';

export default function AIAnalyst() {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingText, setLoadingText] = useState('');
  const [report, setReport] = useState<any>(null); 
  const [metrics, setMetrics] = useState<any>(null); // Store metrics for Visual Audit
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
        setMetrics(aiData.metrics); // Store metrics for Visual Audit
      } else {
        throw new Error('AI returned empty data.');
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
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

  const getScoreRing = (score: number) => {
    if (score >= 90) return 'text-emerald-600';
    if (score >= 70) return 'text-amber-600';
    return 'text-red-600';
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

          {/* 🔥 VISUAL AUDIT SECTION (Screenshots + CWV) */}
          {metrics && (metrics.pageScreenshotDesktop || metrics.pageScreenshotMobile || metrics.coreWebVitals) && (
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
                <svg className="w-5 h-5 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
                Visual Audit & Performance Evidence
              </h3>

              {/* Screenshots */}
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

              {/* Core Web Vitals */}
              {metrics.coreWebVitals && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                    <div className="text-xs text-slate-500 uppercase font-bold mb-1">LCP (Loading)</div>
                    <div className={`text-2xl font-bold ${getCWVColor(metrics.coreWebVitals.lcp || 0, 'lcp')}`}>
                      {metrics.coreWebVitals.lcp ? `${(metrics.coreWebVitals.lcp / 1000).toFixed(1)}s` : 'N/A'}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-1">Target: &lt; 2.5s</div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                    <div className="text-xs text-slate-500 uppercase font-bold mb-1">CLS (Stability)</div>
                    <div className={`text-2xl font-bold ${getCWVColor(metrics.coreWebVitals.cls || 0, 'cls')}`}>
                      {metrics.coreWebVitals.cls ? metrics.coreWebVitals.cls.toFixed(2) : 'N/A'}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-1">Target: &lt; 0.1</div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                    <div className="text-xs text-slate-500 uppercase font-bold mb-1">INP (Responsiveness)</div>
                    <div className={`text-2xl font-bold ${getCWVColor(metrics.coreWebVitals.inp || 0, 'inp')}`}>
                      {metrics.coreWebVitals.inp ? `${metrics.coreWebVitals.inp}ms` : 'N/A'}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-1">Target: &lt; 200ms</div>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                    <div className="text-xs text-slate-500 uppercase font-bold mb-1">Accessibility</div>
                    <div className={`text-2xl font-bold ${getScoreRing(metrics.lighthouseScore || 0)}`}>
                      {metrics.lighthouseScore || 'N/A'}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-1">Target: &gt; 90</div>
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