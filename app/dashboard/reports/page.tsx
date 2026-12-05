'use client';

import { useEffect, useState } from 'react';

export default function ReportsPage() {
  const [reports, setReports] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedReport, setSelectedReport] = useState<any>(null);

  useEffect(() => {
    const fetchReports = async () => {
      try {
        const res = await fetch('/api/reports');
        const data = await res.json();
        setReports(data.reports || []);
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    };
    fetchReports();
  }, []);

  const getCWVColor = (value: number, type: 'lcp' | 'cls' | 'inp') => {
    if (type === 'lcp') return value <= 2500 ? '#10b981' : value <= 4000 ? '#f59e0b' : '#ef4444';
    if (type === 'cls') return value <= 0.1 ? '#10b981' : value <= 0.25 ? '#f59e0b' : '#ef4444';
    if (type === 'inp') return value <= 200 ? '#10b981' : value <= 500 ? '#f59e0b' : '#ef4444';
    return '#0f172a';
  };

  const getScoreColor = (score: number) => {
    if (score >= 90) return '#10b981';
    if (score >= 50) return '#f59e0b';
    return '#ef4444';
  };

  // 🔥 REBUILT PRINT TEMPLATE (Mirrors AI Analyst)
  const handlePrint = () => {
    const r = selectedReport.report || {};
    const m = selectedReport.metrics || {};
    const cwv = m.coreWebVitals || {};
    const lcp = cwv.lcp ? (cwv.lcp / 1000).toFixed(1) + 's' : 'N/A';
    const cls = cwv.cls ? cwv.cls.toFixed(2) : 'N/A';
    const inp = cwv.inp ? cwv.inp + 'ms' : 'N/A';

    const printContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Report - ${selectedReport.url}</title>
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
          .shot-header { background: #f1f5f9; padding: 10px; font-size: 12px; font-weight: bold; }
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
            <div class="url">${selectedReport.url}</div>
          </div>
          <div class="meta">
            <div class="brand">ProductIntel</div>
            <div class="date">${new Date(selectedReport.created_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</div>
          </div>
        </div>

        <div class="score-box">
          <div>
            <h2>Overall Health Score</h2>
            <p style="margin: 5px 0 0; opacity: 0.8; font-size: 14px;">${r.executive_summary || selectedReport.analysis}</p>
          </div>
          <div class="score">${r.overall_score || 'N/A'}<span style="font-size: 16px; opacity: 0.6; margin-left: 5px;">/100</span></div>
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

        ${r.pillars ? `
          <h3>5-Pillar Deep Analysis</h3>
          <div class="pillars-grid">
            ${r.pillars.map((p: any) => `
              <div class="pillar-card">
                <div class="pillar-header">
                  <span>${p.name}</span>
                  <span class="badge ${p.score >= 90 ? 'bg-green' : p.score >= 70 ? 'bg-amber' : 'bg-red'}">${p.score}/100</span>
                </div>
                <p style="font-size: 13px; color: #475569; margin: 0;">${p.analysis}</p>
              </div>
            `).join('')}
          </div>
        ` : ''}

        ${r.roadmap ? `
          <h3>Strategic 30-60-90 Day Roadmap</h3>
          <div class="roadmap">
            <div class="roadmap-card" style="background: #eef2ff;"><div class="roadmap-title" style="color: #4338ca;">Next 30 Days</div><p style="font-size: 13px; margin: 0;">${r.roadmap['30_days']}</p></div>
            <div class="roadmap-card" style="background: #faf5ff;"><div class="roadmap-title" style="color: #7e22ce;">Next 60 Days</div><p style="font-size: 13px; margin: 0;">${r.roadmap['60_days']}</p></div>
            <div class="roadmap-card" style="background: #ecfdf5;"><div class="roadmap-title" style="color: #047857;">Next 90 Days</div><p style="font-size: 13px; margin: 0;">${r.roadmap['90_days']}</p></div>
          </div>
        ` : ''}

        ${r.verified_findings && r.verified_findings.length > 0 ? `
          <h3>Verifier Department Results</h3>
          ${r.verified_findings.map((f: any) => `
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
        ` : ''}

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

  if (loading) return <div className="p-8 text-center text-slate-500">Loading reports...</div>;

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <div className="flex justify-between items-center mb-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Reports</h1>
          <p className="text-slate-600 mt-1">All AI Audits with Visuals, Pillars, and Verifier Data.</p>
        </div>
      </div>

      {reports.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <div className="text-4xl mb-4">📄</div>
          <h3 className="text-lg font-semibold text-slate-900">No reports yet</h3>
          <p className="text-slate-500 mt-2">Run your first AI Audit to generate a report.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {reports.map((report) => (
            <div key={report.id} className="bg-white border border-slate-200 rounded-xl p-6 hover:shadow-md transition cursor-pointer" onClick={() => setSelectedReport(report)}>
              <div className="flex items-center justify-between mb-4">
                <span className="px-2 py-1 bg-indigo-100 text-indigo-700 text-xs rounded font-bold uppercase">AI Audit</span>
                <span className="text-xs text-slate-400">{new Date(report.created_at).toLocaleDateString()}</span>
              </div>
              <h3 className="font-semibold text-slate-900 truncate mb-2">{report.url}</h3>
              <p className="text-sm text-slate-500 line-clamp-3">{report.report?.executive_summary || report.analysis?.substring(0, 100)}...</p>
              <button className="mt-4 text-sm font-medium text-indigo-600 hover:text-indigo-800">View & Download →</button>
            </div>
          ))}
        </div>
      )}

      {/* 🔥 REBUILT PREVIEW MODAL */}
      {selectedReport && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto relative">
            <div className="sticky top-0 bg-white border-b border-slate-200 p-4 flex justify-between items-center z-10">
              <h2 className="font-bold text-slate-900">Report Preview</h2>
              <div className="flex gap-3">
                <button onClick={handlePrint} className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium px-4 py-2 rounded-lg flex items-center gap-2">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"/></svg>
                  Download PDF
                </button>
                <button onClick={() => setSelectedReport(null)} className="text-slate-500 hover:text-slate-900 px-3 py-2">Close</button>
              </div>
            </div>
            
            <div className="p-8 md:p-12 space-y-8">
              {/* Header */}
              <div className="border-b-2 border-slate-900 pb-6 flex justify-between items-end">
                <div>
                  <h1 className="text-3xl font-bold text-slate-900">AI Audit Report</h1>
                  <p className="text-slate-600 mt-2 text-lg font-mono">{selectedReport.url}</p>
                </div>
                <div className="text-right">
                  <div className="text-sm text-slate-500 uppercase tracking-wider font-bold">Generated by</div>
                  <div className="text-xl font-bold text-indigo-600">ProductIntel</div>
                  <div className="text-sm text-slate-500 mt-1">{new Date(selectedReport.created_at).toLocaleDateString()}</div>
                </div>
              </div>

              {/* Score */}
              <div className="bg-slate-900 text-white p-6 rounded-xl flex justify-between items-center">
                <div>
                  <h2 className="text-xl font-bold mb-1">Overall Health Score</h2>
                  <p className="text-indigo-200 text-sm">{selectedReport.report?.executive_summary || selectedReport.analysis}</p>
                </div>
                <div className="text-5xl font-bold">{selectedReport.report?.overall_score || 'N/A'}</div>
              </div>

              {/* Visuals */}
              {(selectedReport.metrics?.pageScreenshotDesktop || selectedReport.metrics?.pageScreenshotMobile) && (
                <div>
                  <h3 className="text-xl font-bold text-slate-900 mb-4 border-l-4 border-indigo-600 pl-3">Visual Audit</h3>
                  <div className="grid grid-cols-2 gap-4">
                    {selectedReport.metrics?.pageScreenshotDesktop && (
                      <div className="border rounded-lg overflow-hidden">
                        <div className="bg-slate-100 px-3 py-1 text-xs font-bold">Desktop</div>
                        <img src={selectedReport.metrics.pageScreenshotDesktop} className="w-full" />
                      </div>
                    )}
                    {selectedReport.metrics?.pageScreenshotMobile && (
                      <div className="border rounded-lg overflow-hidden">
                        <div className="bg-slate-100 px-3 py-1 text-xs font-bold">Mobile</div>
                        <img src={selectedReport.metrics.pageScreenshotMobile} className="w-full" />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Pillars */}
              {selectedReport.report?.pillars && (
                <div>
                  <h3 className="text-xl font-bold text-slate-900 mb-4 border-l-4 border-indigo-600 pl-3">5-Pillar Analysis</h3>
                  <div className="grid grid-cols-3 gap-4">
                    {selectedReport.report.pillars.map((p: any, i: number) => (
                      <div key={i} className="border rounded-lg p-4">
                        <div className="flex justify-between font-bold mb-2">
                          <span>{p.name}</span>
                          <span className={`px-2 py-0.5 rounded text-xs ${p.score >= 90 ? 'bg-green-100 text-green-800' : p.score >= 70 ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800'}`}>{p.score}/100</span>
                        </div>
                        <p className="text-xs text-slate-600">{p.analysis}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Roadmap */}
              {selectedReport.report?.roadmap && (
                <div>
                  <h3 className="text-xl font-bold text-slate-900 mb-4 border-l-4 border-indigo-600 pl-3">30-60-90 Day Roadmap</h3>
                  <div className="grid grid-cols-3 gap-4">
                    <div className="bg-indigo-50 p-4 rounded-lg"><div className="font-bold text-xs text-indigo-700 mb-2">30 DAYS</div><p className="text-xs">{selectedReport.report.roadmap['30_days']}</p></div>
                    <div className="bg-purple-50 p-4 rounded-lg"><div className="font-bold text-xs text-purple-700 mb-2">60 DAYS</div><p className="text-xs">{selectedReport.report.roadmap['60_days']}</p></div>
                    <div className="bg-emerald-50 p-4 rounded-lg"><div className="font-bold text-xs text-emerald-700 mb-2">90 DAYS</div><p className="text-xs">{selectedReport.report.roadmap['90_days']}</p></div>
                  </div>
                </div>
              )}

              {/* Verifier */}
              {selectedReport.report?.verified_findings && selectedReport.report.verified_findings.length > 0 && (
                <div>
                  <h3 className="text-xl font-bold text-slate-900 mb-4 border-l-4 border-indigo-600 pl-3">Verifier Department</h3>
                  <div className="space-y-3">
                    {selectedReport.report.verified_findings.map((f: any, i: number) => (
                      <div key={i} className="border rounded-lg p-4">
                        <div className="flex justify-between mb-2">
                          <strong className="text-sm">{f.title}</strong>
                          <span className={`px-2 py-0.5 rounded text-xs ${f.status === 'VERIFIED' ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>{f.status}</span>
                        </div>
                        <p className="text-xs text-slate-600 mb-2">{f.decision_explanation}</p>
                        {f.evidence && <div className="bg-slate-50 p-2 rounded text-xs font-mono border-l-2 border-indigo-500">Evidence: {f.evidence}</div>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}