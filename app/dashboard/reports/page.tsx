'use client';
import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

type ReportType = 'all' | 'chat' | 'sim' | 'spy' | 'review';

interface UnifiedReport {
  id: string;
  type: 'chat' | 'sim' | 'spy' | 'review';
  title: string;
  subtitle?: string;
  date: string;
  metric?: string;
  metricColor?: string;
  rawData?: any;
  messages?: any[]; // For chat transcripts
}

export default function ExportVault() {
  const [reports, setReports] = useState<UnifiedReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<ReportType>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [exportingReport, setExportingReport] = useState<UnifiedReport | null>(null);

  useEffect(() => { loadAllReports(); }, []);

  const loadAllReports = async () => {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const headers = { 'x-user-id': user.id };

    try {
      const [chatRes, simRes, spyRes] = await Promise.all([
        fetch('/api/ai-strategist', { headers }),
        fetch('/api/simulator', { headers }),
        fetch('/api/competitor-spy', { headers })
      ]);

      const chatData = await chatRes.json();
      const simData = await simRes.json();
      const spyData = await spyRes.json();

      const chats: UnifiedReport[] = (chatData.sessions || []).map((s: any) => ({
        id: `chat-${s.id}`, type: 'chat', title: s.title || 'Untitled Chat Session',
        subtitle: 'AI Lab Conversation', date: s.updated_at || s.created_at, rawData: s
      }));

      const sims: UnifiedReport[] = (Array.isArray(simData) ? simData : []).map((s: any) => ({
        id: `sim-${s.id}`, type: 'sim', title: s.product_description || 'Untitled Simulation',
        subtitle: '1,000 AI Customers', date: s.created_at,
        metric: `Score: ${s.validation_score || 0}/100`,
        metricColor: (s.validation_score || 0) > 70 ? 'text-emerald-600' : (s.validation_score || 0) > 40 ? 'text-amber-600' : 'text-red-600',
        rawData: s
      }));

      const spies: UnifiedReport[] = (Array.isArray(spyData) ? spyData : []).map((c: any) => ({
        id: `spy-${c.id}`, type: 'spy', title: c.name || c.url, subtitle: 'Competitor Deep Dive',
        date: c.created_at, metric: c.status === 'completed' ? '✅ Completed' : '⏳ Pending',
        metricColor: c.status === 'completed' ? 'text-emerald-600' : 'text-amber-600', rawData: c
      }));

      const reviews: UnifiedReport[] = (Array.isArray(spyData) ? spyData : [])
        .filter((c: any) => c.review_analysis)
        .map((c: any) => ({
          id: `review-${c.id}`, type: 'review', title: c.name || c.url, subtitle: 'Review Analysis',
          date: c.created_at, metric: c.review_analysis.source === 'live' ? '🔴 Live Reviews' : '🧠 AI Synthesis',
          metricColor: 'text-indigo-600', rawData: c
        }));

      setReports([...chats, ...sims, ...spies, ...reviews].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()));
    } catch (error) { console.error('Failed to load reports:', error); }
    finally { setLoading(false); }
  };

  const filteredReports = filter === 'all' ? reports : reports.filter(r => r.type === filter);

  // 🔥 EXPORT TO PDF HANDLER
  const handleExport = async (report: UnifiedReport) => {
    if (report.type === 'chat') {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const res = await fetch(`/api/ai-strategist?sessionId=${report.rawData.id}`, { headers: { 'x-user-id': user.id } });
      const data = await res.json();
      setExportingReport({ ...report, messages: data.messages || [] });
    } else {
      setExportingReport(report);
    }
    setTimeout(() => window.print(), 100); // Trigger print dialog after state updates
  };

  const getIcon = (type: string) => type === 'chat' ? '💬' : type === 'sim' ? '🧪' : type === 'spy' ? '🕵️' : '⭐';

  if (loading) return <div className="p-8 text-center text-slate-500">Loading vault...</div>;

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">📁 Export Vault</h1>
        <p className="text-slate-600 mt-1">Your complete intelligence history. View, analyze, and export professional reports.</p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2 mb-6">
        {(['all', 'chat', 'sim', 'spy', 'review'] as ReportType[]).map((type) => (
          <button key={type} onClick={() => setFilter(type)}
            className={`px-4 py-2 text-sm font-medium rounded-lg transition ${filter === type ? 'bg-indigo-600 text-white shadow-md' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}`}>
            {type === 'all' ? 'All Activity' : type === 'chat' ? '💬 AI Lab' : type === 'sim' ? '🧪 Simulator' : type === 'spy' ? '🕵️ Competitor Spy' : '⭐ Review Analyzer'}
          </button>
        ))}
      </div>

      {/* Timeline */}
      {filteredReports.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <div className="text-6xl mb-4">📭</div>
          <h3 className="text-xl font-bold text-slate-900 mb-2">No reports yet</h3>
          <p className="text-slate-600">Run a simulation, chat with the AI, or spy on a competitor to start building your vault.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredReports.map((report) => (
            <div key={report.id} className="bg-white border border-slate-200 rounded-xl shadow-sm hover:shadow-md transition overflow-hidden">
              <div className="p-5 flex items-center justify-between">
                <div className="flex items-center gap-4 cursor-pointer flex-1" onClick={() => setExpandedId(expandedId === report.id ? null : report.id)}>
                  <div className="text-3xl">{getIcon(report.type)}</div>
                  <div>
                    <div className="font-semibold text-slate-900 truncate max-w-xs sm:max-w-md">{report.title}</div>
                    <div className="text-xs text-slate-500 mt-0.5">{report.subtitle} • {new Date(report.date).toLocaleDateString()}</div>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  {report.metric && <div className={`text-sm font-bold ${report.metricColor}`}>{report.metric}</div>}
                  <button onClick={() => handleExport(report)} className="px-3 py-1.5 text-xs font-bold bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition flex items-center gap-2">
                    📄 Export PDF
                  </button>
                </div>
              </div>
              {expandedId === report.id && (
                <div className="border-t border-slate-100 bg-slate-50 p-5 text-sm text-slate-700">
                  {report.type === 'sim' && <div>Buy: {report.rawData.buy_percentage}% • Maybe: {report.rawData.maybe_percentage}% • Pass: {report.rawData.pass_percentage}%</div>}
                  {report.type === 'spy' && <div><strong>Kill Shot:</strong> {report.rawData.analysis?.kill_shot || 'Pending'}</div>}
                  {report.type === 'review' && <div><strong>Top Complaint:</strong> {report.rawData.review_analysis?.what_users_hate?.[0] || 'Pending'}</div>}
                  {report.type === 'chat' && <div className="italic">Navigate to AI Lab to view the full transcript.</div>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 🔥 STANDARD PDF PRINT OVERLAY */}
      {exportingReport && (
        <div id="printable-report" className="hidden print:block fixed inset-0 bg-white z-[9999] overflow-y-auto p-12">
          <div className="max-w-4xl mx-auto">
            {/* Header */}
            <div className="border-b-2 border-indigo-600 pb-6 mb-10 flex justify-between items-end">
              <div>
                <div className="flex items-center gap-3 mb-2">
                  <div className="w-10 h-10 bg-indigo-600 rounded-lg flex items-center justify-center text-white font-bold text-lg">PI</div>
                  <h1 className="text-2xl font-bold text-slate-900">ProductIntel</h1>
                </div>
                <p className="text-xs text-slate-500 uppercase tracking-wider">Confidential Business Intelligence</p>
              </div>
              <div className="text-right">
                <p className="text-sm font-medium text-slate-900">{new Date(exportingReport.date).toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
                <p className="text-xs text-slate-500 mt-1">Report Type: {exportingReport.subtitle}</p>
              </div>
            </div>

            {/* Title Section */}
            <div className="mb-10">
              <h2 className="text-3xl font-bold text-slate-900 mb-2">{exportingReport.title}</h2>
              <p className="text-slate-600">{exportingReport.subtitle} • Generated by ProductIntel AI</p>
            </div>

            {/* Content based on type */}
            {exportingReport.type === 'spy' && exportingReport.rawData?.analysis && (
              <div className="space-y-8">
                <section><h3 className="text-lg font-bold text-indigo-600 uppercase mb-3 border-b border-slate-200 pb-2">💰 Pricing Model</h3><p className="text-slate-800 leading-relaxed">{exportingReport.rawData.analysis.pricing_summary}</p></section>
                <section><h3 className="text-lg font-bold text-indigo-600 uppercase mb-3 border-b border-slate-200 pb-2">🔑 Core Features</h3><ul className="list-disc ml-5 space-y-2 text-slate-800">{exportingReport.rawData.analysis.core_features?.map((f: string, i: number) => <li key={i}>{f}</li>)}</ul></section>
                <section><h3 className="text-lg font-bold text-red-600 uppercase mb-3 border-b border-slate-200 pb-2">💣 Fatal Flaws</h3><ul className="list-disc ml-5 space-y-2 text-slate-800">{exportingReport.rawData.analysis.fatal_flaws?.map((f: string, i: number) => <li key={i}>{f}</li>)}</ul></section>
                <section className="bg-emerald-50 p-6 rounded-lg border border-emerald-200"><h3 className="text-lg font-bold text-emerald-800 uppercase mb-2">⚔️ The Kill Shot</h3><p className="text-emerald-900 font-medium leading-relaxed">{exportingReport.rawData.analysis.kill_shot}</p></section>
              </div>
            )}

            {exportingReport.type === 'review' && exportingReport.rawData?.review_analysis && (
              <div className="space-y-8">
                <section><h3 className="text-lg font-bold text-red-600 uppercase mb-3 border-b border-slate-200 pb-2">😡 What Users Hate</h3><ul className="list-disc ml-5 space-y-2 text-slate-800">{exportingReport.rawData.review_analysis.what_users_hate?.map((h: string, i: number) => <li key={i}>{h}</li>)}</ul></section>
                <section><h3 className="text-lg font-bold text-emerald-600 uppercase mb-3 border-b border-slate-200 pb-2">❤️ What Users Love</h3><ul className="list-disc ml-5 space-y-2 text-slate-800">{exportingReport.rawData.review_analysis.what_users_love?.map((l: string, i: number) => <li key={i}>{l}</li>)}</ul></section>
                <section className="bg-indigo-50 p-6 rounded-lg border border-indigo-200"><h3 className="text-lg font-bold text-indigo-800 uppercase mb-2">💡 Your Opportunity</h3><p className="text-indigo-900 font-medium leading-relaxed">{exportingReport.rawData.review_analysis.opportunity}</p></section>
              </div>
            )}

            {exportingReport.type === 'sim' && exportingReport.rawData && (
              <div className="space-y-8">
                <div className="grid grid-cols-3 gap-4 text-center mb-8">
                  <div className="bg-emerald-50 p-4 rounded-lg border border-emerald-200"><div className="text-xs uppercase text-emerald-700 font-bold">Will Buy</div><div className="text-3xl font-black text-emerald-600">{exportingReport.rawData.buy_percentage}%</div></div>
                  <div className="bg-amber-50 p-4 rounded-lg border border-amber-200"><div className="text-xs uppercase text-amber-700 font-bold">Maybe</div><div className="text-3xl font-black text-amber-600">{exportingReport.rawData.maybe_percentage}%</div></div>
                  <div className="bg-red-50 p-4 rounded-lg border border-red-200"><div className="text-xs uppercase text-red-700 font-bold">Will Pass</div><div className="text-3xl font-black text-red-600">{exportingReport.rawData.pass_percentage}%</div></div>
                </div>
                <section><h3 className="text-lg font-bold text-indigo-600 uppercase mb-3 border-b border-slate-200 pb-2">📊 Adversarial VC Report</h3><div className="prose prose-slate max-w-none text-slate-800"><ReactMarkdown remarkPlugins={[remarkGfm]}>{exportingReport.rawData.final_report}</ReactMarkdown></div></section>
              </div>
            )}

            {exportingReport.type === 'chat' && (
              <div className="space-y-6">
                {exportingReport.messages?.map((msg: any, i: number) => (
                  <div key={i} className={`p-4 rounded-lg ${msg.role === 'user' ? 'bg-slate-100' : 'bg-indigo-50 border border-indigo-100'}`}>
                    <div className="text-xs font-bold uppercase mb-2 text-slate-500">{msg.role === 'user' ? 'User Query' : 'AI Strategist'}</div>
                    <div className="text-slate-800 whitespace-pre-wrap">{msg.content}</div>
                  </div>
                ))}
              </div>
            )}

            {/* Footer */}
            <div className="mt-16 pt-6 border-t border-slate-200 text-center">
              <p className="text-xs text-slate-400">© {new Date().getFullYear()} ProductIntel. Confidential Business Intelligence.</p>
              <p className="text-[10px] text-slate-300 mt-1">This report was generated using AI analysis. Verify critical data points before making financial decisions.</p>
            </div>
          </div>
        </div>
      )}

      {/* 🔥 PRINT STYLES */}
      <style jsx global>{`
        @media print {
          body * { visibility: hidden; }
          #printable-report, #printable-report * { visibility: visible; }
          #printable-report { position: absolute; left: 0; top: 0; width: 100%; margin: 0; padding: 40px; box-shadow: none; display: block !important; }
          .no-print { display: none !important; }
          @page { size: A4; margin: 1cm; }
        }
      `}</style>
    </div>
  );
}