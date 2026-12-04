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

  // 🔥 BULLETPROOF PRINT WITH IMAGES
  const handlePrint = () => {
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
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; padding: 40px; line-height: 1.6; margin: 0; }
          .header { border-bottom: 3px solid #4f46e5; padding-bottom: 20px; margin-bottom: 30px; display: flex; justify-content: space-between; align-items: flex-end; }
          .header h1 { margin: 0; font-size: 32px; color: #0f172a; }
          .header .url { margin: 8px 0 0; color: #4f46e5; font-size: 14px; font-family: monospace; }
          .meta { text-align: right; }
          .meta .label { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: bold; letter-spacing: 1px; }
          .meta .brand { font-size: 22px; font-weight: bold; color: #4f46e5; margin-top: 4px; }
          .meta .date { font-size: 12px; color: #64748b; margin-top: 5px; }
          h2 { font-size: 22px; margin-top: 35px; margin-bottom: 15px; color: #0f172a; border-left: 4px solid #4f46e5; padding-left: 12px; }
          .summary-box { background: #f8fafc; padding: 24px; border-radius: 8px; border: 1px solid #e2e8f0; white-space: pre-wrap; font-size: 14px; color: #334155; line-height: 1.7; }
          
          .screenshots { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-top: 20px; }
          .shot-card { border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; }
          .shot-header { background: #f1f5f9; padding: 10px 14px; font-size: 12px; font-weight: bold; color: #0f172a; display: flex; justify-content: space-between; }
          .shot-header span { color: #64748b; font-size: 10px; text-transform: uppercase; }
          .shot-img { width: 100%; height: auto; display: block; background: #f8fafc; }
          .shot-empty { padding: 40px 20px; text-align: center; color: #94a3b8; font-size: 12px; background: #f8fafc; }
          
          .metrics-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 15px; margin-top: 20px; }
          .metric-card { background: #f8fafc; padding: 18px; border-radius: 8px; border: 1px solid #e2e8f0; }
          .metric-label { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: bold; letter-spacing: 0.5px; margin-bottom: 8px; }
          .metric-value { font-size: 28px; font-weight: bold; }
          .metric-target { font-size: 10px; color: #94a3b8; margin-top: 4px; }
          
          .score-badge { display: inline-block; padding: 6px 14px; border-radius: 20px; font-size: 12px; font-weight: bold; color: white; margin-top: 10px; }
          
          .findings { margin-top: 20px; }
          .finding { border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin-bottom: 12px; }
          .finding-header { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
          .severity { padding: 3px 10px; border-radius: 4px; font-size: 10px; font-weight: bold; color: white; text-transform: uppercase; }
          .sev-critical { background: #ef4444; }
          .sev-major { background: #f97316; }
          .sev-minor { background: #3b82f6; }
          .finding-title { font-weight: bold; font-size: 14px; }
          .finding-desc { font-size: 13px; color: #475569; margin-bottom: 8px; }
          .finding-fix { font-size: 12px; color: #0f172a; background: #f1f5f9; padding: 8px 12px; border-radius: 6px; border-left: 3px solid #4f46e5; }
          .finding-fix strong { color: #4f46e5; }
          
          .footer { margin-top: 50px; padding-top: 20px; border-top: 1px solid #e2e8f0; text-align: center; font-size: 10px; color: #94a3b8; }
          
          @media print {
            body { padding: 0; }
            @page { margin: 2cm; size: A4; }
            .screenshots { page-break-inside: avoid; }
            .finding { page-break-inside: avoid; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h1>Website Audit Report</h1>
            <div class="url">${selectedReport.url}</div>
          </div>
          <div class="meta">
            <div class="label">Generated by</div>
            <div class="brand">ProductIntel</div>
            <div class="date">${new Date(selectedReport.created_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</div>
          </div>
        </div>

        ${m.lighthouseScore > 0 ? `<div style="text-align: right; margin-bottom: 20px;"><span class="score-badge" style="background: ${getScoreColor(m.lighthouseScore)};">Accessibility Score: ${m.lighthouseScore}/100</span></div>` : ''}

        <h2>Visual Inspection</h2>
        <div class="screenshots">
          <div class="shot-card">
            <div class="shot-header">Desktop Inspection <span>1024px</span></div>
            ${m.pageScreenshotDesktop ? `<img class="shot-img" src="${m.pageScreenshotDesktop}" />` : '<div class="shot-empty">Screenshot unavailable</div>'}
          </div>
          <div class="shot-card">
            <div class="shot-header">Mobile Inspection <span>375px</span></div>
            ${m.pageScreenshotMobile ? `<img class="shot-img" src="${m.pageScreenshotMobile}" />` : '<div class="shot-empty">Screenshot unavailable</div>'}
          </div>
        </div>

        <h2>Performance Metrics (Google PageSpeed)</h2>
        <div class="metrics-grid">
          <div class="metric-card">
            <div class="metric-label">LCP (Loading)</div>
            <div class="metric-value" style="color: ${getCWVColor(cwv.lcp || 0, 'lcp')}">${lcp}</div>
            <div class="metric-target">Target: &lt; 2.5s</div>
          </div>
          <div class="metric-card">
            <div class="metric-label">CLS (Stability)</div>
            <div class="metric-value" style="color: ${getCWVColor(cwv.cls || 0, 'cls')}">${cls}</div>
            <div class="metric-target">Target: &lt; 0.1</div>
          </div>
          <div class="metric-card">
            <div class="metric-label">INP (Responsiveness)</div>
            <div class="metric-value" style="color: ${getCWVColor(cwv.inp || 0, 'inp')}">${inp}</div>
            <div class="metric-target">Target: &lt; 200ms</div>
          </div>
          <div class="metric-card">
            <div class="metric-label">Accessibility</div>
            <div class="metric-value" style="color: ${getScoreColor(m.lighthouseScore || 0)}">${m.lighthouseScore || 'N/A'}</div>
            <div class="metric-target">Target: &gt; 90</div>
          </div>
        </div>

        <h2>Executive Summary</h2>
        <div class="summary-box">${selectedReport.analysis}</div>

        ${selectedReport.findings && selectedReport.findings.length > 0 ? `
          <h2>Detailed Findings (${selectedReport.findings.length})</h2>
          <div class="findings">
            ${selectedReport.findings.map((f: any, i: number) => `
              <div class="finding">
                <div class="finding-header">
                  <span class="severity sev-${f.severity?.toLowerCase()}">${f.severity}</span>
                  <span class="finding-title">${f.title}</span>
                </div>
                <div class="finding-desc">${f.description}</div>
                <div class="finding-fix"><strong>Fix:</strong> ${f.fix}</div>
              </div>
            `).join('')}
          </div>
        ` : ''}

        <div class="footer">
          Confidential report generated by ProductIntel • ${new Date().getFullYear()} • Do not distribute without permission.
        </div>

        <script>
          window.onload = function() { 
            setTimeout(function() { window.print(); }, 500); 
          }
        </script>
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
          <p className="text-slate-600 mt-1">Generate and share professional audit reports with screenshots and metrics.</p>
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
              <p className="text-sm text-slate-500 line-clamp-3">{report.analysis?.substring(0, 100)}...</p>
              <button className="mt-4 text-sm font-medium text-indigo-600 hover:text-indigo-800">View & Download →</button>
            </div>
          ))}
        </div>
      )}

      {/* 🔥 PREVIEW MODAL */}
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
            
            <div className="p-8 md:p-12">
              <div className="border-b-2 border-slate-900 pb-6 mb-8 flex justify-between items-end">
                <div>
                  <h1 className="text-3xl font-bold text-slate-900">Website Audit Report</h1>
                  <p className="text-slate-600 mt-2 text-lg font-mono">{selectedReport.url}</p>
                </div>
                <div className="text-right">
                  <div className="text-sm text-slate-500 uppercase tracking-wider font-bold">Generated by</div>
                  <div className="text-xl font-bold text-indigo-600">ProductIntel</div>
                  <div className="text-sm text-slate-500 mt-1">{new Date(selectedReport.created_at).toLocaleDateString()}</div>
                </div>
              </div>

              <h2 className="text-xl font-bold text-slate-900 mb-4">Executive Summary</h2>
              <div className="whitespace-pre-wrap text-slate-700 leading-relaxed mb-8 bg-slate-50 p-6 rounded-lg border border-slate-100">
                {selectedReport.analysis}
              </div>

              <div className="mt-12 pt-6 border-t border-slate-200 text-center text-xs text-slate-400">
                Confidential report generated by ProductIntel. Do not distribute without permission.
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}