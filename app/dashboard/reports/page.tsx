'use client';
import { useState, useEffect, useRef } from 'react';
import { supabase } from '../../../lib/supabaseClient';
import html2pdf from 'html2pdf.js';

type ReportType = 'all' | 'audit' | 'sim' | 'spy' | 'review' | 'chat';

interface UnifiedReport {
  id: string;
  type: ReportType;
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
  const [isDownloading, setIsDownloading] = useState(false);
  
  // 🔥 BRANDING & AUDIT STATE
  const [agencyName, setAgencyName] = useState('');
  const [agencyLogo, setAgencyLogo] = useState<string | null>(null);
  const [clientName, setClientName] = useState('');
  const [auditUrl, setAuditUrl] = useState('');
  const [isAuditing, setIsAuditing] = useState(false);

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
      const [chatRes, simRes, spyRes, auditRes] = await Promise.all([
        fetch('/api/ai-strategist', { headers }),
        fetch('/api/simulator', { headers }),
        fetch('/api/competitor-spy', { headers }),
        fetch('/api/website-audit', { headers })
      ]);
      const chatData = await chatRes.json();
      const simData = await simRes.json();
      const spyData = await spyRes.json();
      const auditData = await auditRes.json();

      const chats: UnifiedReport[] = (chatData.sessions || []).map((s: any) => ({ id: `chat-${s.id}`, type: 'chat', title: s.title || 'Untitled Chat', subtitle: 'AI Lab Conversation', date: s.updated_at || s.created_at, rawData: s }));
      const sims: UnifiedReport[] = (Array.isArray(simData) ? simData : []).map((s: any) => ({ id: `sim-${s.id}`, type: 'sim', title: s.product_description || 'Untitled Sim', subtitle: '1,000 AI Customers', date: s.created_at, metric: `Score: ${s.validation_score || 0}/100`, metricColor: 'text-emerald-600', rawData: s }));
      const spies: UnifiedReport[] = (Array.isArray(spyData) ? spyData : []).map((c: any) => ({ id: `spy-${c.id}`, type: 'spy', title: c.name || c.url, subtitle: 'Competitor Deep Dive', date: c.created_at, metric: c.status === 'completed' ? '✅ Completed' : '⏳ Pending', metricColor: 'text-emerald-600', rawData: c }));
      const reviews: UnifiedReport[] = (Array.isArray(spyData) ? spyData : []).filter((c: any) => c.review_analysis).map((c: any) => ({ id: `review-${c.id}`, type: 'review', title: c.name || c.url, subtitle: 'Review Analysis', date: c.created_at, metric: '🔴 Live Data', metricColor: 'text-indigo-600', rawData: c }));
      const audits: UnifiedReport[] = (Array.isArray(auditData) ? auditData : []).map((a: any) => ({ 
        id: `audit-${a.id}`, type: 'audit', title: a.target_url, subtitle: '21-Point Website Audit', date: a.created_at, 
        metric: `Score: ${a.scores?.total || 0}/100`, metricColor: (a.scores?.total || 0) > 75 ? 'text-emerald-600' : 'text-amber-600', rawData: a 
      }));

      setReports([...audits, ...chats, ...sims, ...spies, ...reviews].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()));
    } catch (error) { console.error('Failed to load reports:', error); }
    finally { setLoading(false); }
  };

  const handleRunAudit = async () => {
    if (!auditUrl.trim()) return;
    setIsAuditing(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const res = await fetch('/api/website-audit', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-user-id': user.id },
      body: JSON.stringify({ url: auditUrl })
    });
    if (res.ok) { setAuditUrl(''); await loadAllReports(); }
    else { alert('Audit failed. Check URL and try again.'); }
    setIsAuditing(false);
  };

  const filteredReports = filter === 'all' ? reports : reports.filter(r => r.type === filter);

  // 🔥 DIRECT DOWNLOAD FUNCTION
  const handleDownload = async (report: UnifiedReport) => {
    if (report.type === 'chat') {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const res = await fetch(`/api/ai-strategist?sessionId=${report.rawData.id}`, { headers: { 'x-user-id': user.id } });
      const data = await res.json();
      setExportingReport({ ...report, messages: data.messages || [] });
    } else {
      setExportingReport(report);
    }

    // Wait for React to render the off-screen PDF div
    setTimeout(async () => {
      const element = document.getElementById('pdf-download-container');
      if (!element) return;

      setIsDownloading(true);
      const opt = {
        margin: 0,
        filename: `${clientName || 'Client'}-${report.type === 'audit' ? 'Website-Audit' : 'Report'}.pdf`,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, logging: false },
        jsPDF: { unit: 'in', format: 'a4', orientation: 'portrait' },
        pagebreak: { mode: ['avoid-all', 'css', 'legacy'] }
      };

      try {
        await html2pdf().set(opt).from(element).save();
      } catch (e) {
        console.error('PDF generation failed:', e);
      } finally {
        setIsDownloading(false);
        setExportingReport(null); // Clean up
      }
    }, 500);
  };

  const getIcon = (type: string) => type === 'chat' ? '💬' : type === 'sim' ? '🧪' : type === 'spy' ? '🕵️' : type === 'review' ? '⭐' : '🌐';

  if (loading) return <div className="p-8 text-center text-slate-500">Loading vault...</div>;

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto">
      {/* 🔥 BRANDING & AUDIT BAR */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 mb-8 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">🏢 Agency Settings</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <input type="text" value={agencyName} onChange={(e) => saveAgencyName(e.target.value)} placeholder="Agency Name" className="px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
          <input type="text" value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Client Name (For Filename)" className="px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
          <input type="file" accept="image/*" onChange={handleLogoUpload} className="text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-indigo-50 file:text-indigo-700" />
          <div className="flex gap-2">
            <input type="text" value={auditUrl} onChange={(e) => setAuditUrl(e.target.value)} placeholder="https://client-website.com" className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
            <button onClick={handleRunAudit} disabled={isAuditing} className="px-4 py-2 bg-indigo-600 text-white text-sm font-bold rounded-lg hover:bg-indigo-700 disabled:opacity-50">
              {isAuditing ? 'Scanning...' : 'Run Audit'}
            </button>
          </div>
        </div>
      </div>

      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">📁 Export Vault</h1>
        <p className="text-slate-600 mt-1">Generate premium, white-labeled client audits.</p>
      </div>

      <div className="flex flex-wrap gap-2 mb-6">
        {(['all', 'audit', 'chat', 'sim', 'spy', 'review'] as ReportType[]).map((type) => (
          <button key={type} onClick={() => setFilter(type)} className={`px-4 py-2 text-sm font-medium rounded-lg transition ${filter === type ? 'bg-indigo-600 text-white shadow-md' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}`}>
            {type === 'all' ? 'All' : type === 'audit' ? '🌐 Website Audits' : type === 'chat' ? '💬 AI Lab' : type === 'sim' ? '🧪 Simulator' : type === 'spy' ? '🕵️ Spy' : '⭐ Reviews'}
          </button>
        ))}
      </div>

      {filteredReports.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <div className="text-6xl mb-4">📭</div>
          <h3 className="text-xl font-bold text-slate-900 mb-2">No reports yet</h3>
          <p className="text-slate-600">Run a website audit, simulation, or spy on a competitor to start building your vault.</p>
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
                  <button 
                    onClick={() => handleDownload(report)} 
                    disabled={isDownloading}
                    className="px-4 py-2 text-xs font-bold bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition flex items-center gap-2 disabled:opacity-50"
                  >
                    {isDownloading ? 'Generating...' : '⬇️ Download PDF'}
                  </button>
                </div>
              </div>
              {expandedId === report.id && (
                <div className="border-t border-slate-100 bg-slate-50 p-5 text-sm text-slate-700">
                  {report.type === 'audit' && <div><strong>Total Score:</strong> {report.rawData.scores?.total}/100 • <strong>Perf:</strong> {report.rawData.scores?.performance} • <strong>SEO:</strong> {report.rawData.scores?.seo}</div>}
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

      {/* 🔥 OFF-SCREEN PDF CONTAINER (For html2pdf to render) */}
      {exportingReport && (
        <div id="pdf-download-container" className="fixed -left-[10000px] top-0 w-[210mm] bg-white text-slate-900 font-sans">
          <div className="p-[15mm]">
            
            {/* COVER PAGE */}
            <div className="h-[250mm] flex flex-col justify-between border-b-4 border-indigo-600 pb-12 mb-12" style={{ pageBreakAfter: 'always' }}>
              <div>
                {agencyLogo && <img src={agencyLogo} alt="Agency Logo" className="h-16 mb-8 object-contain" />}
                <div className="text-sm font-bold text-indigo-600 uppercase tracking-widest mb-4">Comprehensive Strategic Audit</div>
                <h1 className="text-5xl font-black text-slate-900 mb-6 leading-tight">
                  {exportingReport.type === 'audit' ? 'Website & UX Audit' : 'Market Intelligence Report'}<br/>
                  <span className="text-indigo-600">for {clientName || 'Your Client'}</span>
                </h1>
                <p className="text-lg text-slate-600 max-w-2xl">
                  {exportingReport.type === 'audit' 
                    ? 'A deep-dive technical, visual, and content analysis based on 21 industry-standard checkpoints.' 
                    : 'A comprehensive deep-dive into competitive positioning, customer sentiment, and actionable growth levers.'}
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

            {/* ================= WEBSITE AUDIT CONTENT ================= */}
            {exportingReport.type === 'audit' && exportingReport.rawData?.audit_data && (
              <>
                <div className="mb-12" style={{ pageBreakInside: 'avoid' }}>
                  <h2 className="text-2xl font-bold text-slate-900 mb-6 border-b-2 border-slate-200 pb-2">1. Executive Summary & Scoring</h2>
                  <div className="grid grid-cols-3 gap-4 mb-8">
                    {Object.entries(exportingReport.rawData.scores || {}).map(([key, val]: [string, any]) => (
                      <div key={key} className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                        <div className="text-xs uppercase text-slate-500 font-bold mb-2">{key.replace('_', ' ')}</div>
                        <div className="flex items-end gap-2">
                          <span className={`text-2xl font-black ${(val as number) > 75 ? 'text-emerald-600' : (val as number) > 50 ? 'text-amber-600' : 'text-red-600'}`}>{val}</span>
                          <span className="text-xs text-slate-400 mb-1">/100</span>
                        </div>
                        <div className="w-full bg-slate-200 rounded-full h-1.5 mt-2">
                          <div className={`h-1.5 rounded-full ${(val as number) > 75 ? 'bg-emerald-500' : (val as number) > 50 ? 'bg-amber-500' : 'bg-red-500'}`} style={{ width: `${val}%` }}></div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mb-12" style={{ pageBreakInside: 'avoid' }}>
                  <h2 className="text-2xl font-bold text-slate-900 mb-6 border-b-2 border-slate-200 pb-2">2. Detailed Analysis</h2>
                  <div className="space-y-6">
                    {Object.entries(exportingReport.rawData.audit_data.sections || {}).map(([key, val]: [string, any]) => (
                      <div key={key} style={{ pageBreakInside: 'avoid' }}>
                        <h3 className="text-lg font-bold text-indigo-600 mb-2">{key.replace(/_/g, ' ').toUpperCase()}</h3>
                        <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">{val}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mb-12" style={{ pageBreakInside: 'avoid' }}>
                  <h2 className="text-2xl font-bold text-slate-900 mb-6 border-b-2 border-slate-200 pb-2">3. Findings & Recommendations</h2>
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-left">
                        <th className="p-2 border border-slate-200 font-bold">Category</th>
                        <th className="p-2 border border-slate-200 font-bold">Finding</th>
                        <th className="p-2 border border-slate-200 font-bold">Risk</th>
                        <th className="p-2 border border-slate-200 font-bold">Recommendation</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(exportingReport.rawData.audit_data.findings || []).map((f: any, i: number) => (
                        <tr key={i} style={{ pageBreakInside: 'avoid' }}>
                          <td className="p-2 border border-slate-200 font-medium">{f.category}</td>
                          <td className="p-2 border border-slate-200">{f.finding}</td>
                          <td className="p-2 border border-slate-200">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${f.risk === 'Critical' ? 'bg-red-100 text-red-700' : f.risk === 'High' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-700'}`}>
                              {f.risk}
                            </span>
                          </td>
                          <td className="p-2 border border-slate-200">{f.recommendation}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mb-12" style={{ pageBreakInside: 'avoid' }}>
                  <h2 className="text-2xl font-bold text-slate-900 mb-6 border-b-2 border-slate-200 pb-2">4. Final Conclusion</h2>
                  <div className="space-y-4">
                    <div>
                      <h3 className="text-base font-bold text-emerald-700 mb-2">Key Strengths</h3>
                      <ul className="list-disc ml-5 space-y-1 text-sm text-slate-700">{exportingReport.rawData.audit_data.summary?.strengths?.map((s: string, i: number) => <li key={i}>{s}</li>)}</ul>
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-red-700 mb-2">Major Weaknesses</h3>
                      <ul className="list-disc ml-5 space-y-1 text-sm text-slate-700">{exportingReport.rawData.audit_data.summary?.weaknesses?.map((s: string, i: number) => <li key={i}>{s}</li>)}</ul>
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* ================= MARKET INTEL CONTENT ================= */}
            {exportingReport.type === 'spy' && exportingReport.rawData?.analysis && (
              <div className="mb-12" style={{ pageBreakInside: 'avoid' }}>
                <h2 className="text-2xl font-bold text-slate-900 mb-6 border-b-2 border-slate-200 pb-2">Competitor Intelligence: {exportingReport.title}</h2>
                <div className="space-y-6">
                  <div><h3 className="text-lg font-bold text-indigo-600 mb-2">💰 Pricing Model</h3><p className="text-sm text-slate-800 leading-relaxed">{exportingReport.rawData.analysis.pricing_summary}</p></div>
                  <div><h3 className="text-lg font-bold text-red-600 mb-2">💣 Fatal Flaws</h3><ul className="list-disc ml-5 space-y-1 text-sm text-slate-800">{exportingReport.rawData.analysis.fatal_flaws?.map((f: string, i: number) => <li key={i}>{f}</li>)}</ul></div>
                  <div className="bg-emerald-50 p-6 rounded-xl border-2 border-emerald-200 mt-6">
                    <h3 className="text-lg font-bold text-emerald-800 mb-2">⚔️ The Kill Shot</h3>
                    <p className="text-emerald-900 font-medium leading-relaxed text-sm">{exportingReport.rawData.analysis.kill_shot}</p>
                  </div>
                </div>
              </div>
            )}

            {exportingReport.type === 'review' && exportingReport.rawData?.review_analysis && (
              <div className="mb-12" style={{ pageBreakInside: 'avoid' }}>
                <h2 className="text-2xl font-bold text-slate-900 mb-6 border-b-2 border-slate-200 pb-2">Customer Sentiment: {exportingReport.title}</h2>
                <div className="space-y-6">
                  <div><h3 className="text-lg font-bold text-red-600 mb-2">😡 What Users Hate</h3><ul className="list-disc ml-5 space-y-1 text-sm text-slate-800">{exportingReport.rawData.review_analysis.what_users_hate?.map((h: string, i: number) => <li key={i}>{h}</li>)}</ul></div>
                  <div className="bg-indigo-50 p-6 rounded-xl border-2 border-indigo-200 mt-6">
                    <h3 className="text-lg font-bold text-indigo-800 mb-2">💡 Strategic Recommendation</h3>
                    <p className="text-indigo-900 font-medium leading-relaxed text-sm">{exportingReport.rawData.review_analysis.opportunity}</p>
                  </div>
                </div>
              </div>
            )}

            {exportingReport.type === 'sim' && exportingReport.rawData && (
              <div className="mb-12" style={{ pageBreakInside: 'avoid' }}>
                <h2 className="text-2xl font-bold text-slate-900 mb-6 border-b-2 border-slate-200 pb-2">Adversarial VC Report</h2>
                <div className="prose prose-sm max-w-none text-slate-800 whitespace-pre-wrap">{exportingReport.rawData.final_report}</div>
              </div>
            )}

            {exportingReport.type === 'chat' && (
              <div className="mb-12" style={{ pageBreakInside: 'avoid' }}>
                <h2 className="text-2xl font-bold text-slate-900 mb-6 border-b-2 border-slate-200 pb-2">Strategic Consultation Transcript</h2>
                <div className="space-y-4">
                  {exportingReport.messages?.map((msg: any, i: number) => (
                    <div key={i} className={`p-4 rounded-xl ${msg.role === 'user' ? 'bg-slate-100' : 'bg-indigo-50 border border-indigo-100'}`}>
                      <div className="text-xs font-bold uppercase mb-1 text-slate-500">{msg.role === 'user' ? 'Client Query' : 'AI Strategist'}</div>
                      <div className="text-sm text-slate-800 whitespace-pre-wrap">{msg.content}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* FOOTER */}
            <div className="mt-12 pt-6 border-t-2 border-slate-200 text-center">
              <p className="text-xs font-bold text-slate-900">Confidential Strategic Audit</p>
              <p className="text-[10px] text-slate-500 mt-1">Prepared by {agencyName || 'ProductIntel AI'} • {new Date().getFullYear()}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}