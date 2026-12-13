'use client';
import { useState, useEffect, useRef } from 'react';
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
  messages?: any[];
}

export default function ExportVault() {
  const [reports, setReports] = useState<UnifiedReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<ReportType>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [exportingReport, setExportingReport] = useState<UnifiedReport | null>(null);
  
  // 🔥 BRANDING STATE
  const [agencyName, setAgencyName] = useState('');
  const [agencyLogo, setAgencyLogo] = useState<string | null>(null);
  const [clientName, setClientName] = useState('');

  useEffect(() => { 
    loadAllReports(); 
    loadAgencySettings();
  }, []);

  const loadAgencySettings = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await supabase.from('agency_settings').select('*').eq('user_id', user.id).single();
    if (data?.agency_name) setAgencyName(data.agency_name);
  };

  const saveAgencyName = async (name: string) => {
    setAgencyName(name);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    await supabase.from('agency_settings').upsert({ user_id: user.id, agency_name: name, updated_at: new Date().toISOString() });
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => setAgencyLogo(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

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

      const chats: UnifiedReport[] = (chatData.sessions || []).map((s: any) => ({ id: `chat-${s.id}`, type: 'chat', title: s.title || 'Untitled Chat Session', subtitle: 'AI Lab Conversation', date: s.updated_at || s.created_at, rawData: s }));
      const sims: UnifiedReport[] = (Array.isArray(simData) ? simData : []).map((s: any) => ({ id: `sim-${s.id}`, type: 'sim', title: s.product_description || 'Untitled Simulation', subtitle: '1,000 AI Customers', date: s.created_at, metric: `Score: ${s.validation_score || 0}/100`, metricColor: (s.validation_score || 0) > 70 ? 'text-emerald-600' : (s.validation_score || 0) > 40 ? 'text-amber-600' : 'text-red-600', rawData: s }));
      const spies: UnifiedReport[] = (Array.isArray(spyData) ? spyData : []).map((c: any) => ({ id: `spy-${c.id}`, type: 'spy', title: c.name || c.url, subtitle: 'Competitor Deep Dive', date: c.created_at, metric: c.status === 'completed' ? '✅ Completed' : '⏳ Pending', metricColor: c.status === 'completed' ? 'text-emerald-600' : 'text-amber-600', rawData: c }));
      const reviews: UnifiedReport[] = (Array.isArray(spyData) ? spyData : []).filter((c: any) => c.review_analysis).map((c: any) => ({ id: `review-${c.id}`, type: 'review', title: c.name || c.url, subtitle: 'Review Analysis', date: c.created_at, metric: c.review_analysis.source === 'live' ? '🔴 Live Reviews' : '🧠 AI Synthesis', metricColor: 'text-indigo-600', rawData: c }));

      setReports([...chats, ...sims, ...spies, ...reviews].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()));
    } catch (error) { console.error('Failed to load reports:', error); }
    finally { setLoading(false); }
  };

  const filteredReports = filter === 'all' ? reports : reports.filter(r => r.type === filter);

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
    setTimeout(() => window.print(), 150);
  };

  const getIcon = (type: string) => type === 'chat' ? '💬' : type === 'sim' ? '🧪' : type === 'spy' ? '🕵️' : '⭐';

  if (loading) return <div className="p-8 text-center text-slate-500">Loading vault...</div>;

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto">
      {/* 🔥 BRANDING BAR */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 mb-8 shadow-sm">
        <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-4">🏢 Agency Branding (White-Label)</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="text-xs font-medium text-slate-500 mb-1 block">Agency Name</label>
            <input type="text" value={agencyName} onChange={(e) => saveAgencyName(e.target.value)} placeholder="e.g. Apex Growth Consulting" className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-500 mb-1 block">Client Name (For Cover Page)</label>
            <input type="text" value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="e.g. Acme Corp" className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-500 mb-1 block">Upload Logo</label>
            <input type="file" accept="image/*" onChange={handleLogoUpload} className="w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100" />
          </div>
        </div>
      </div>

      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">📁 Export Vault</h1>
        <p className="text-slate-600 mt-1">Generate premium, white-labeled client audits.</p>
      </div>

      <div className="flex flex-wrap gap-2 mb-6">
        {(['all', 'chat', 'sim', 'spy', 'review'] as ReportType[]).map((type) => (
          <button key={type} onClick={() => setFilter(type)} className={`px-4 py-2 text-sm font-medium rounded-lg transition ${filter === type ? 'bg-indigo-600 text-white shadow-md' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}`}>
            {type === 'all' ? 'All Activity' : type === 'chat' ? '💬 AI Lab' : type === 'sim' ? '🧪 Simulator' : type === 'spy' ? '🕵️ Competitor Spy' : '⭐ Review Analyzer'}
          </button>
        ))}
      </div>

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
                    📄 Export Audit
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

      {/* 🔥 THE $2,000 WHITE-LABEL PDF LAYOUT */}
      {exportingReport && (
        <div id="printable-report" className="hidden print:block fixed inset-0 bg-white z-[9999] overflow-y-auto">
          <div className="max-w-4xl mx-auto p-12">
            
            {/* COVER PAGE */}
            <div className="h-[90vh] flex flex-col justify-between border-b-4 border-indigo-600 pb-12 mb-12 page-break-after">
              <div>
                {agencyLogo && <img src={agencyLogo} alt="Agency Logo" className="h-16 mb-8 object-contain" />}
                <div className="text-sm font-bold text-indigo-600 uppercase tracking-widest mb-4">Strategic Intelligence Audit</div>
                <h1 className="text-6xl font-black text-slate-900 mb-6 leading-tight">
                  Market & Growth Analysis<br/>
                  <span className="text-indigo-600">for {clientName || 'Your Client'}</span>
                </h1>
                <p className="text-xl text-slate-600 max-w-2xl">
                  A comprehensive deep-dive into competitive positioning, customer sentiment, and actionable growth levers.
                </p>
              </div>
              <div className="flex justify-between items-end text-sm text-slate-500">
                <div>
                  <div className="font-bold text-slate-900 mb-1">Prepared by:</div>
                  <div>{agencyName || 'ProductIntel AI'}</div>
                </div>
                <div className="text-right">
                  <div className="font-bold text-slate-900 mb-1">Date:</div>
                  <div>{new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</div>
                </div>
              </div>
            </div>

            {/* EXECUTIVE SUMMARY */}
            <div className="mb-16 break-inside-avoid">
              <h2 className="text-3xl font-bold text-slate-900 mb-8 border-b-2 border-slate-200 pb-4">1. Executive Summary</h2>
              <div className="prose prose-lg max-w-none text-slate-700">
                <p>This report synthesizes live market data, competitor intelligence, and synthetic customer modeling to identify the highest-leverage growth opportunities for <strong>{clientName || 'the client'}</strong>.</p>
                {exportingReport.type === 'sim' && (
                  <div className="grid grid-cols-3 gap-6 my-8">
                    <div className="bg-emerald-50 p-6 rounded-xl border border-emerald-200 text-center">
                      <div className="text-xs uppercase text-emerald-700 font-bold mb-2">Will Buy</div>
                      <div className="text-4xl font-black text-emerald-600">{exportingReport.rawData.buy_percentage}%</div>
                    </div>
                    <div className="bg-amber-50 p-6 rounded-xl border border-amber-200 text-center">
                      <div className="text-xs uppercase text-amber-700 font-bold mb-2">Maybe</div>
                      <div className="text-4xl font-black text-amber-600">{exportingReport.rawData.maybe_percentage}%</div>
                    </div>
                    <div className="bg-red-50 p-6 rounded-xl border border-red-200 text-center">
                      <div className="text-xs uppercase text-red-700 font-bold mb-2">Will Pass</div>
                      <div className="text-4xl font-black text-red-600">{exportingReport.rawData.pass_percentage}%</div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* DYNAMIC CONTENT BASED ON REPORT TYPE */}
            {exportingReport.type === 'spy' && exportingReport.rawData?.analysis && (
              <div className="mb-16 break-inside-avoid">
                <h2 className="text-3xl font-bold text-slate-900 mb-8 border-b-2 border-slate-200 pb-4">2. Competitor Intelligence: {exportingReport.title}</h2>
                <div className="space-y-8">
                  <div><h3 className="text-xl font-bold text-indigo-600 mb-3">💰 Pricing Model</h3><p className="text-slate-800 leading-relaxed text-lg">{exportingReport.rawData.analysis.pricing_summary}</p></div>
                  <div><h3 className="text-xl font-bold text-indigo-600 mb-3">🔑 Core Features</h3><ul className="list-disc ml-5 space-y-2 text-slate-800 text-lg">{exportingReport.rawData.analysis.core_features?.map((f: string, i: number) => <li key={i}>{f}</li>)}</ul></div>
                  <div><h3 className="text-xl font-bold text-red-600 mb-3">💣 Fatal Flaws</h3><ul className="list-disc ml-5 space-y-2 text-slate-800 text-lg">{exportingReport.rawData.analysis.fatal_flaws?.map((f: string, i: number) => <li key={i}>{f}</li>)}</ul></div>
                  <div className="bg-emerald-50 p-8 rounded-xl border-2 border-emerald-200 mt-8">
                    <h3 className="text-xl font-bold text-emerald-800 mb-4">⚔️ The Kill Shot (How to Beat Them)</h3>
                    <p className="text-emerald-900 font-medium leading-relaxed text-lg">{exportingReport.rawData.analysis.kill_shot}</p>
                  </div>
                </div>
              </div>
            )}

            {exportingReport.type === 'review' && exportingReport.rawData?.review_analysis && (
              <div className="mb-16 break-inside-avoid">
                <h2 className="text-3xl font-bold text-slate-900 mb-8 border-b-2 border-slate-200 pb-4">2. Customer Sentiment Analysis: {exportingReport.title}</h2>
                <div className="space-y-8">
                  <div><h3 className="text-xl font-bold text-red-600 mb-3">😡 What Users Hate (The Poaching Opportunity)</h3><ul className="list-disc ml-5 space-y-2 text-slate-800 text-lg">{exportingReport.rawData.review_analysis.what_users_hate?.map((h: string, i: number) => <li key={i}>{h}</li>)}</ul></div>
                  <div><h3 className="text-xl font-bold text-emerald-600 mb-3">❤️ What Users Love</h3><ul className="list-disc ml-5 space-y-2 text-slate-800 text-lg">{exportingReport.rawData.review_analysis.what_users_love?.map((l: string, i: number) => <li key={i}>{l}</li>)}</ul></div>
                  <div className="bg-indigo-50 p-8 rounded-xl border-2 border-indigo-200 mt-8">
                    <h3 className="text-xl font-bold text-indigo-800 mb-4">💡 Strategic Recommendation</h3>
                    <p className="text-indigo-900 font-medium leading-relaxed text-lg">{exportingReport.rawData.review_analysis.opportunity}</p>
                  </div>
                </div>
              </div>
            )}

            {exportingReport.type === 'sim' && exportingReport.rawData && (
              <div className="mb-16 break-inside-avoid">
                <h2 className="text-3xl font-bold text-slate-900 mb-8 border-b-2 border-slate-200 pb-4">2. Adversarial VC Report</h2>
                <div className="prose prose-lg max-w-none text-slate-800"><ReactMarkdown remarkPlugins={[remarkGfm]}>{exportingReport.rawData.final_report}</ReactMarkdown></div>
              </div>
            )}

            {exportingReport.type === 'chat' && (
              <div className="mb-16 break-inside-avoid">
                <h2 className="text-3xl font-bold text-slate-900 mb-8 border-b-2 border-slate-200 pb-4">2. Strategic Consultation Transcript</h2>
                <div className="space-y-6">
                  {exportingReport.messages?.map((msg: any, i: number) => (
                    <div key={i} className={`p-6 rounded-xl ${msg.role === 'user' ? 'bg-slate-100' : 'bg-indigo-50 border border-indigo-100'}`}>
                      <div className="text-xs font-bold uppercase mb-2 text-slate-500">{msg.role === 'user' ? 'Client Query' : 'AI Strategist'}</div>
                      <div className="text-slate-800 whitespace-pre-wrap text-lg">{msg.content}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* FOOTER */}
            <div className="mt-20 pt-8 border-t-2 border-slate-200 text-center">
              <p className="text-sm font-bold text-slate-900">Confidential Strategic Audit</p>
              <p className="text-xs text-slate-500 mt-2">Prepared by {agencyName || 'ProductIntel AI'} • {new Date().getFullYear()}</p>
              <p className="text-[10px] text-slate-400 mt-4 max-w-lg mx-auto">This report contains AI-generated insights based on live market data. Verify critical financial or legal data points before making executive decisions.</p>
            </div>
          </div>
        </div>
      )}

      {/* 🔥 PRINT STYLES */}
      <style jsx global>{`
        @media print {
          body * { visibility: hidden; }
          #printable-report, #printable-report * { visibility: visible; }
          #printable-report { position: absolute; left: 0; top: 0; width: 100%; margin: 0; padding: 0; box-shadow: none; display: block !important; background: white; }
          .no-print { display: none !important; }
          @page { size: A4; margin: 2cm; }
          .page-break-after { page-break-after: always; }
          .break-inside-avoid { break-inside: avoid; }
        }
      `}</style>
    </div>
  );
}