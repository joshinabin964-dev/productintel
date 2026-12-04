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

  const handlePrint = () => {
    window.print();
  };

  if (loading) return <div className="p-8 text-center text-slate-500">Loading reports...</div>;

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      {/* 🔥 Print Styles: Only hide UI elements, show the report */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #printable-report,
          #printable-report * {
            visibility: visible;
          }
          #printable-report {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            margin: 0;
            padding: 20px;
            background: white;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      <div className="flex justify-between items-center mb-8 no-print">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Reports</h1>
          <p className="text-slate-600 mt-1">Generate and share professional audit reports.</p>
        </div>
      </div>

      {reports.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <div className="text-4xl mb-4">📄</div>
          <h3 className="text-lg font-semibold text-slate-900">No reports yet</h3>
          <p className="text-slate-500 mt-2">Run your first AI Audit to generate a report.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 no-print">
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

      {/* 🔥 THE PRINTABLE REPORT VIEW */}
      {selectedReport && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4 overflow-y-auto no-print">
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
            
            {/* 🔥 This is the actual content that gets printed */}
            <div id="printable-report" className="p-8 md:p-12">
              <div className="border-b-2 border-slate-900 pb-6 mb-8 flex justify-between items-end">
                <div>
                  <h1 className="text-3xl font-bold text-slate-900">Website Audit Report</h1>
                  <p className="text-slate-600 mt-2 text-lg">{selectedReport.url}</p>
                </div>
                <div className="text-right">
                  <div className="text-sm text-slate-500 uppercase tracking-wider font-bold">Generated by</div>
                  <div className="text-xl font-bold text-indigo-600">ProductIntel</div>
                  <div className="text-sm text-slate-500 mt-1">{new Date(selectedReport.created_at).toLocaleDateString()}</div>
                </div>
              </div>

              <div className="prose prose-slate max-w-none">
                <h2 className="text-xl font-bold text-slate-900 mb-4">Executive Summary</h2>
                <div className="whitespace-pre-wrap text-slate-700 leading-relaxed mb-8 bg-slate-50 p-6 rounded-lg border border-slate-100">
                  {selectedReport.analysis}
                </div>

                <h2 className="text-xl font-bold text-slate-900 mb-4">Technical Details</h2>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div className="bg-slate-50 p-4 rounded border border-slate-100">
                    <div className="font-bold text-slate-900">Model Used</div>
                    <div className="text-slate-600">{selectedReport.model || 'AI Engine v1'}</div>
                  </div>
                  <div className="bg-slate-50 p-4 rounded border border-slate-100">
                    <div className="font-bold text-slate-900">Report ID</div>
                    <div className="text-slate-600 font-mono text-xs">{selectedReport.id?.substring(0, 8)}</div>
                  </div>
                </div>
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