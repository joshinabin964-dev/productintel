'use client';
import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';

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

// 🔥 CLEAN SECTION LABELS (kills the "2 UI" / "17 UX" raw-key leak)
const SECTION_LABELS: Record<string, string> = {
  '1_overview': 'Overview', '2_ui': 'UI & Layout', '3_typography': 'Typography',
  '4_color': 'Color & Contrast', '5_spacing': 'Spacing & Whitespace', '6_header': 'Header & Navigation',
  '7_hero': 'Hero Section', '8_buttons': 'Buttons & CTAs', '9_images': 'Images & Media',
  '10_responsive': 'Responsive Design', '11_seo': 'SEO', '12_performance': 'Performance',
  '13_accessibility': 'Accessibility', '14_content': 'Content & Copy', '15_footer': 'Footer',
  '16_security': 'Security', '17_ux': 'UX & Usability',
};

// 🔥 HONEST "missing" detector — never invent, but don't spam N/A either
const isMissing = (v: any) => !v || /data unavailable|n\/a|not captured|not measured/i.test(String(v).trim());

export default function ExportVault() {
  const [reports, setReports] = useState<UnifiedReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<ReportType>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [exportingReport, setExportingReport] = useState<UnifiedReport | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);

  const [agencyName, setAgencyName] = useState('');
  const [agencyLogo, setAgencyLogo] = useState<string | null>(null);
  const [clientName, setClientName] = useState('');
  const [auditUrl, setAuditUrl] = useState('');
  const [isAuditing, setIsAuditing] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    loadAllReports();
    loadAgencySettings();
  }, []);

  const loadAgencySettings = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await supabase.from('agency_settings').select('*').eq('user_id', user.id).single();
    if (data?.agency_name) setAgencyName(data.agency_name);
    if (data?.agency_logo) setAgencyLogo(data.agency_logo);
  };

  const saveAgencyName = async (name: string) => {
    setAgencyName(name);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    await supabase.from('agency_settings').upsert({ user_id: user.id, agency_name: name, agency_logo: agencyLogo, updated_at: new Date().toISOString() });
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = async () => {
      const b64 = reader.result as string;
      setAgencyLogo(b64);
      const { data: { user } } = await supabase.auth.getUser();
      if (user) await supabase.from('agency_settings').upsert({ user_id: user.id, agency_name: agencyName, agency_logo: b64, updated_at: new Date().toISOString() });
    };
    reader.readAsDataURL(file);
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
      const spies: UnifiedReport[] = (Array.isArray(spyData) ? spyData : []).filter((c: any) => c.analysis).map((c: any) => ({ id: `spy-${c.id}`, type: 'spy', title: c.name || c.url, subtitle: 'Competitor Deep Dive', date: c.created_at, metric: '✅ Completed', metricColor: 'text-emerald-600', rawData: c }));
      const reviews: UnifiedReport[] = (Array.isArray(spyData) ? spyData : []).filter((c: any) => c.review_analysis).map((c: any) => ({ id: `review-${c.id}`, type: 'review', title: c.name || c.url, subtitle: 'Review Analysis', date: c.created_at, metric: '🔴 Live Data', metricColor: 'text-indigo-600', rawData: c }));

      const audits: UnifiedReport[] = (Array.isArray(auditData) ? auditData : []).map((a: any) => {
        const s = a.scores || {};
        const weights = { ui: 0.15, typography: 0.10, ux: 0.10, responsive: 0.10, seo: 0.15, performance: 0.15, accessibility: 0.10, security: 0.10, content: 0.05 };
        let total = 0;
        for (const [key, weight] of Object.entries(weights)) total += (s[key] || 50) * (weight as number);
        const calculatedTotal = Math.round(total);
        return { id: `audit-${a.id}`, type: 'audit', title: a.target_url, subtitle: '21-Point Website Audit', date: a.created_at, metric: `Score: ${calculatedTotal}/100`, metricColor: calculatedTotal > 75 ? 'text-emerald-600' : calculatedTotal > 50 ? 'text-amber-600' : 'text-red-600', rawData: { ...a, scores: { ...s, total: calculatedTotal } } };
      });

      setReports([...audits, ...chats, ...sims, ...spies, ...reviews].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()));
    } catch (error) { console.error('Failed to load reports:', error); }
    finally { setLoading(false); }
  };

  const handleRunAudit = async () => {
    if (!auditUrl.trim()) return;
    setIsAuditing(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const res = await fetch('/api/website-audit', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-user-id': user.id }, body: JSON.stringify({ url: auditUrl }) });
    if (res.ok) { setAuditUrl(''); await loadAllReports(); } else { alert('Audit failed. Check URL and try again.'); }
    setIsAuditing(false);
  };

  const filteredReports = filter === 'all' ? reports : reports.filter(r => r.type === filter);

  const handleDownload = async (report: UnifiedReport) => {
    setIsDownloading(true);
    if (report.type === 'chat') {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setIsDownloading(false); return; }
      const res = await fetch(`/api/ai-strategist?sessionId=${report.rawData.id}`, { headers: { 'x-user-id': user.id } });
      const data = await res.json();
      setExportingReport({ ...report, messages: data.messages || [] });
    } else {
      setExportingReport(report);
    }
    setTimeout(() => {
      window.print();
      setIsDownloading(false);
      setExportingReport(null);
    }, 700);
  };

  const getIcon = (type: string) => type === 'chat' ? '💬' : type === 'sim' ? '🧪' : type === 'spy' ? '🕵️' : type === 'review' ? '⭐' : '🌐';

  const renderComplaint = (h: any, i: number) => {
    const text = typeof h === 'string' ? h : h?.text || '';
    const category = typeof h === 'object' ? h?.category : null;
    const source = typeof h === 'object' ? h?.source : null;
    return (
      <li key={i} style={{ marginBottom: '6px' }}>
        {text}
        {category && <span style={{ marginLeft: '8px', fontSize: '10px', fontWeight: 'bold', color: '#B91C1C', background: '#FEE2E2', padding: '2px 6px', borderRadius: '4px' }}>{category}</span>}
        {source && source !== 'not stated' && <span style={{ marginLeft: '8px', fontSize: '10px', color: '#4F46E5' }}>🔗 {source}</span>}
      </li>
    );
  };

  // 🔥 DEDUP: collapse identical findings (same category + same finding text) the LLM echoed.
  // Keeps the FIRST occurrence. Fixes the duplicate rows you saw in the findings table.
  const dedupeFindings = (arr: any[]) => {
    const seen = new Set<string>();
    return (arr || []).filter((f: any) => {
      const key = `${(f?.category || '').toLowerCase().trim()}|${String(f?.finding || '').toLowerCase().trim()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };

  if (loading) return <div className="p-8 text-center text-slate-500">Loading vault...</div>;

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">📁 Export Vault</h1>
          <p className="text-slate-600 mt-1">Generate premium, white-labeled client audits.</p>
          <p className="text-slate-400 text-xs mt-1">💡 Tip: in the print dialog, uncheck <strong>"Headers and footers"</strong> for a clean, fully-branded PDF.</p>
        </div>
        <button onClick={() => setShowSettings(!showSettings)} className="px-4 py-2 text-sm font-medium bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition flex items-center gap-2">
          ⚙️ {showSettings ? 'Hide Branding' : 'Branding & New Audit'}
        </button>
      </div>

      {showSettings && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 mb-8 shadow-sm space-y-4">
          <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">🏢 Agency Settings</h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <input type="text" value={agencyName} onChange={(e) => saveAgencyName(e.target.value)} placeholder="Agency Name" className="px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
            <input type="text" value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Client Name (For Filename)" className="px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
            <input type="file" accept="image/*" onChange={handleLogoUpload} className="text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-indigo-50 file:text-indigo-700" />
            <div className="flex gap-2">
              <input type="text" value={auditUrl} onChange={(e) => setAuditUrl(e.target.value)} placeholder="https://client-website.com" className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
              <button onClick={handleRunAudit} disabled={isAuditing} className="px-4 py-2 bg-indigo-600 text-white text-sm font-bold rounded-lg hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap">
                {isAuditing ? 'Scanning...' : 'Run Audit'}
              </button>
            </div>
          </div>
        </div>
      )}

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
                  <button onClick={() => handleDownload(report)} disabled={isDownloading} className="px-4 py-2 text-xs font-bold bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition flex items-center gap-2 disabled:opacity-50">
                    {isDownloading ? 'Generating...' : '⬇️ Download PDF'}
                  </button>
                </div>
              </div>
              {expandedId === report.id && (
                <div className="border-t border-slate-100 bg-slate-50 p-5 text-sm text-slate-700">
                  {report.type === 'audit' && <div><strong>Total Score:</strong> {report.rawData.scores?.total}/100 • <strong>Perf:</strong> {report.rawData.scores?.performance} • <strong>SEO:</strong> {report.rawData.scores?.seo}</div>}
                  {report.type === 'sim' && <div>Buy: {report.rawData.buy_percentage}% • Maybe: {report.rawData.maybe_percentage}% • Pass: {report.rawData.pass_percentage}%</div>}
                  {report.type === 'spy' && <div><strong>Kill Shot:</strong> {report.rawData.analysis?.kill_shot || 'Pending'}</div>}
                  {report.type === 'review' && <div><strong>Top Complaint:</strong> {typeof report.rawData.review_analysis?.what_users_hate?.[0] === 'object' ? report.rawData.review_analysis.what_users_hate[0].text : report.rawData.review_analysis?.what_users_hate?.[0] || 'Pending'}</div>}
                  {report.type === 'chat' && <div className="italic">Navigate to AI Lab to view the full transcript.</div>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {exportingReport && (
        <div id="print-report" className="hidden print:block">
          <div style={{ maxWidth: '210mm', margin: '0 auto', padding: '10mm', fontFamily: 'sans-serif', color: 'black' }}>

            <div style={{ minHeight: '200mm', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', borderBottom: '4px solid #4F46E5', paddingBottom: '48px', marginBottom: '0', pageBreakAfter: 'always' }}>
              <div>
                {agencyLogo && <img src={agencyLogo} alt="Agency Logo" style={{ height: '64px', marginBottom: '32px', objectFit: 'contain' }} />}
                <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#4F46E5', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '16px' }}>Comprehensive Strategic Audit</div>
                <h1 style={{ fontSize: '44px', fontWeight: '900', color: '#0F172A', marginBottom: '24px', lineHeight: 1.1 }}>
                  {exportingReport.type === 'audit' ? 'Website & UX Audit' : exportingReport.type === 'sim' ? 'Market Validation Report' : exportingReport.type === 'review' ? 'Customer Sentiment Report' : exportingReport.type === 'spy' ? 'Competitor Intelligence Report' : 'Strategic Consultation'}<br />
                  <span style={{ color: '#4F46E5' }}>for {clientName || 'Your Client'}</span>
                </h1>
                <p style={{ fontSize: '18px', color: '#475569', maxWidth: '600px' }}>
                  {exportingReport.type === 'audit' ? 'A deep-dive technical, visual, and content analysis based on 21 industry-standard checkpoints.' : 'A comprehensive deep-dive into competitive positioning, customer sentiment, and actionable growth levers.'}
                </p>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', fontSize: '14px', color: '#64748B' }}>
                <div><div style={{ fontWeight: 'bold', color: '#0F172A', marginBottom: '4px' }}>Prepared by:</div><div>{agencyName || 'ProductIntel AI'}</div></div>
                <div style={{ textAlign: 'right' }}><div style={{ fontWeight: 'bold', color: '#0F172A', marginBottom: '4px' }}>Date:</div><div>{new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</div></div>
              </div>
            </div>

            {exportingReport.type === 'audit' && exportingReport.rawData?.audit_data && (
              <>
                <div style={{ marginBottom: '48px', pageBreakInside: 'avoid' }}>
                  <h2 style={{ fontSize: '24px', fontWeight: 'bold', color: '#0F172A', marginBottom: '24px', borderBottom: '2px solid #E2E8F0', paddingBottom: '8px' }}>1. Executive Summary & Scoring</h2>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px', marginBottom: '32px' }}>
                    {Object.entries(exportingReport.rawData.scores || {}).filter(([k]) => k !== 'total').map(([key, val]: [string, any]) => (
                      <div key={key} style={{ background: '#F8FAFC', padding: '16px', borderRadius: '12px', border: '1px solid #E2E8F0' }}>
                        <div style={{ fontSize: '10px', textTransform: 'uppercase', color: '#64748B', fontWeight: 'bold', marginBottom: '8px' }}>{key.replace('_', ' ')}</div>
                        <div style={{ display: 'flex', alignItems: 'flex-end', gap: '8px' }}>
                          <span style={{ fontSize: '24px', fontWeight: '900', color: (val as number) > 75 ? '#059669' : (val as number) > 50 ? '#D97706' : '#DC2626' }}>{val !== null && val !== undefined ? val : '—'}</span>
                          <span style={{ fontSize: '12px', color: '#94A3B8', marginBottom: '2px' }}>/100</span>
                        </div>
                        <div style={{ width: '100%', background: '#E2E8F0', borderRadius: '9999px', height: '6px', marginTop: '8px' }}>
                          <div style={{ height: '6px', borderRadius: '9999px', background: (val as number) > 75 ? '#10B981' : (val as number) > 50 ? '#F59E0B' : '#EF4444', width: `${val !== null && val !== undefined ? val : 0}%` }}></div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div style={{ marginBottom: '48px' }}>
                  <h2 style={{ fontSize: '24px', fontWeight: 'bold', color: '#0F172A', marginBottom: '24px', borderBottom: '2px solid #E2E8F0', paddingBottom: '8px' }}>2. Detailed Analysis</h2>
                  {(() => {
                    const all = Object.entries(exportingReport.rawData.audit_data.sections || {});
                    const present = all.filter(([, v]: any) => !isMissing(v));
                    const missingCount = all.length - present.length;
                    return (
                      <>
                        {missingCount > 0 && (
                          <p style={{ fontSize: '12px', color: '#64748B', marginBottom: '16px', fontStyle: 'italic' }}>
                            Automated coverage: {present.length} of {all.length} checkpoints returned data. {missingCount} require manual review.
                          </p>
                        )}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                          {present.map(([key, val]: any) => (
                            <div key={key} style={{ pageBreakInside: 'avoid' }}>
                              <h3 style={{ fontSize: '18px', fontWeight: 'bold', color: '#4F46E5', marginBottom: '8px' }}>{SECTION_LABELS[key] || key.replace(/^\d+_/, '').replace(/_/g, ' ').toUpperCase()}</h3>
                              <p style={{ fontSize: '14px', color: '#334155', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{val}</p>
                            </div>
                          ))}
                        </div>
                      </>
                    );
                  })()}
                </div>

                <div style={{ marginBottom: '48px' }}>
                  <h2 style={{ fontSize: '24px', fontWeight: 'bold', color: '#0F172A', marginBottom: '24px', borderBottom: '2px solid #E2E8F0', paddingBottom: '8px' }}>3. Findings & Recommendations</h2>
                  <table style={{ width: '100%', fontSize: '12px', borderCollapse: 'collapse' }}>
                    <thead><tr style={{ background: '#F1F5F9', textAlign: 'left' }}>
                      <th style={{ padding: '8px', border: '1px solid #E2E8F0' }}>Category</th><th style={{ padding: '8px', border: '1px solid #E2E8F0' }}>Finding</th><th style={{ padding: '8px', border: '1px solid #E2E8F0' }}>Risk</th><th style={{ padding: '8px', border: '1px solid #E2E8F0' }}>Recommendation</th>
                    </tr></thead>
                    <tbody>
                      {/* 🔥 DEDUP applied here */}
                      {dedupeFindings(exportingReport.rawData.audit_data.findings).map((f: any, i: number) => (
                        <tr key={i} style={{ pageBreakInside: 'avoid' }}>
                          <td style={{ padding: '8px', border: '1px solid #E2E8F0', fontWeight: '500' }}>{f.category}</td>
                          <td style={{ padding: '8px', border: '1px solid #E2E8F0' }}>{f.finding}</td>
                          <td style={{ padding: '8px', border: '1px solid #E2E8F0' }}><span style={{ padding: '2px 8px', borderRadius: '4px', fontSize: '10px', fontWeight: 'bold', background: f.risk === 'Critical' ? '#FEE2E2' : f.risk === 'High' ? '#FEF3C7' : '#F1F5F9', color: f.risk === 'Critical' ? '#B91C1C' : f.risk === 'High' ? '#B45309' : '#334155' }}>{f.risk}</span></td>
                          <td style={{ padding: '8px', border: '1px solid #E2E8F0' }}>{f.recommendation}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div style={{ marginBottom: '48px' }}>
                  <h2 style={{ fontSize: '24px', fontWeight: 'bold', color: '#0F172A', marginBottom: '24px', borderBottom: '2px solid #E2E8F0', paddingBottom: '8px' }}>4. Final Conclusion</h2>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    <div><h3 style={{ fontSize: '16px', fontWeight: 'bold', color: '#047857', marginBottom: '8px' }}>Key Strengths</h3><ul style={{ listStyleType: 'disc', marginLeft: '20px', color: '#334155', fontSize: '14px' }}>{exportingReport.rawData.audit_data.summary?.strengths?.map((s: string, i: number) => <li key={i}>{s}</li>)}</ul></div>
                    <div><h3 style={{ fontSize: '16px', fontWeight: 'bold', color: '#B91C1C', marginBottom: '8px' }}>Major Weaknesses</h3><ul style={{ listStyleType: 'disc', marginLeft: '20px', color: '#334155', fontSize: '14px' }}>{exportingReport.rawData.audit_data.summary?.weaknesses?.map((s: string, i: number) => <li key={i}>{s}</li>)}</ul></div>
                  </div>
                </div>
                {exportingReport.rawData.audit_data.audit_notice && (
                  <div style={{ background: '#FFFBEB', border: '1px solid #FCD34D', padding: '16px', borderRadius: '8px', fontSize: '11px', color: '#92400E' }}>⚠️ {exportingReport.rawData.audit_data.audit_notice}</div>
                )}
              </>
            )}

            {exportingReport.type === 'spy' && exportingReport.rawData?.analysis && (
              <div style={{ marginBottom: '48px' }}>
                <h2 style={{ fontSize: '24px', fontWeight: 'bold', color: '#0F172A', marginBottom: '24px', borderBottom: '2px solid #E2E8F0', paddingBottom: '8px' }}>Competitor Intelligence: {exportingReport.title}</h2>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                  <div><h3 style={{ fontSize: '18px', fontWeight: 'bold', color: '#4F46E5', marginBottom: '8px' }}>💰 Pricing Model</h3><p style={{ fontSize: '14px', color: '#1E293B', lineHeight: 1.6 }}>{exportingReport.rawData.analysis.pricing_summary}</p></div>
                  {exportingReport.rawData.analysis.core_features?.length > 0 && (<div><h3 style={{ fontSize: '18px', fontWeight: 'bold', color: '#4F46E5', marginBottom: '8px' }}>🔑 Core Features</h3><ul style={{ listStyleType: 'disc', marginLeft: '20px', color: '#1E293B', fontSize: '14px' }}>{exportingReport.rawData.analysis.core_features.map((f: string, i: number) => <li key={i}>{f}</li>)}</ul></div>)}
                  <div><h3 style={{ fontSize: '18px', fontWeight: 'bold', color: '#DC2626', marginBottom: '8px' }}>💣 Fatal Flaws</h3><ul style={{ listStyleType: 'disc', marginLeft: '20px', color: '#1E293B', fontSize: '14px' }}>{exportingReport.rawData.analysis.fatal_flaws?.map((f: string, i: number) => <li key={i}>{f}</li>)}</ul></div>
                  <div style={{ background: '#ECFDF5', padding: '24px', borderRadius: '12px', border: '2px solid #A7F3D0', marginTop: '24px' }}><h3 style={{ fontSize: '18px', fontWeight: 'bold', color: '#065F46', marginBottom: '8px' }}>⚔️ The Kill Shot</h3><p style={{ color: '#064E3B', fontWeight: '500', lineHeight: '1.6', fontSize: '14px' }}>{exportingReport.rawData.analysis.kill_shot}</p></div>
                </div>
              </div>
            )}

            {exportingReport.type === 'review' && exportingReport.rawData?.review_analysis && (
              <div style={{ marginBottom: '48px' }}>
                <h2 style={{ fontSize: '24px', fontWeight: 'bold', color: '#0F172A', marginBottom: '24px', borderBottom: '2px solid #E2E8F0', paddingBottom: '8px' }}>Customer Sentiment: {exportingReport.title}</h2>
                {exportingReport.rawData.review_analysis.data_source === 'search-fallback' && (
                  <div style={{ background: '#FFFBEB', border: '1px solid #FCD34D', padding: '12px', borderRadius: '8px', fontSize: '12px', color: '#92400E', marginBottom: '16px' }}>📡 Direct site access was blocked — built from public articles/reviews.</div>
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                  <div><h3 style={{ fontSize: '18px', fontWeight: 'bold', color: '#DC2626', marginBottom: '8px' }}>😡 What Users Hate</h3><ul style={{ listStyleType: 'disc', marginLeft: '20px', color: '#1E293B', fontSize: '14px' }}>{exportingReport.rawData.review_analysis.what_users_hate?.map((h: any, i: number) => renderComplaint(h, i))}</ul></div>
                  <div><h3 style={{ fontSize: '18px', fontWeight: 'bold', color: '#059669', marginBottom: '8px' }}>❤️ What Users Love</h3><ul style={{ listStyleType: 'disc', marginLeft: '20px', color: '#1E293B', fontSize: '14px' }}>{exportingReport.rawData.review_analysis.what_users_love?.map((l: string, i: number) => <li key={i}>{l}</li>)}</ul></div>
                  <div style={{ background: '#EEF2FF', padding: '24px', borderRadius: '12px', border: '2px solid #C7D2FE', marginTop: '24px' }}><h3 style={{ fontSize: '18px', fontWeight: 'bold', color: '#3730A3', marginBottom: '8px' }}>💡 Strategic Opportunity</h3><p style={{ color: '#312E81', fontWeight: '500', lineHeight: '1.6', fontSize: '14px' }}>{exportingReport.rawData.review_analysis.opportunity}</p></div>
                </div>
              </div>
            )}

            {exportingReport.type === 'sim' && exportingReport.rawData && (
              <div style={{ marginBottom: '48px' }}>
                <h2 style={{ fontSize: '24px', fontWeight: 'bold', color: '#0F172A', marginBottom: '24px', borderBottom: '2px solid #E2E8F0', paddingBottom: '8px' }}>Adversarial VC Report</h2>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '24px' }}>
                  <div style={{ background: '#F8FAFC', padding: '12px', borderRadius: '8px', textAlign: 'center', border: '1px solid #E2E8F0' }}><div style={{ fontSize: '10px', color: '#64748B', textTransform: 'uppercase' }}>Validation</div><div style={{ fontSize: '22px', fontWeight: '900', color: '#4F46E5' }}>{exportingReport.rawData.validation_score}/100</div></div>
                  <div style={{ background: '#F8FAFC', padding: '12px', borderRadius: '8px', textAlign: 'center', border: '1px solid #E2E8F0' }}><div style={{ fontSize: '10px', color: '#64748B', textTransform: 'uppercase' }}>Will Buy</div><div style={{ fontSize: '22px', fontWeight: '900', color: '#059669' }}>{exportingReport.rawData.buy_percentage}%</div></div>
                  <div style={{ background: '#F8FAFC', padding: '12px', borderRadius: '8px', textAlign: 'center', border: '1px solid #E2E8F0' }}><div style={{ fontSize: '10px', color: '#64748B', textTransform: 'uppercase' }}>Maybe</div><div style={{ fontSize: '22px', fontWeight: '900', color: '#D97706' }}>{exportingReport.rawData.maybe_percentage}%</div></div>
                  <div style={{ background: '#F8FAFC', padding: '12px', borderRadius: '8px', textAlign: 'center', border: '1px solid #E2E8F0' }}><div style={{ fontSize: '10px', color: '#64748B', textTransform: 'uppercase' }}>Will Pass</div><div style={{ fontSize: '22px', fontWeight: '900', color: '#DC2626' }}>{exportingReport.rawData.pass_percentage}%</div></div>
                </div>
                <div style={{ fontSize: '14px', color: '#1E293B', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{exportingReport.rawData.final_report}</div>
                <div style={{ background: '#FFFBEB', border: '1px solid #FCD34D', padding: '16px', borderRadius: '8px', fontSize: '11px', color: '#92400E', marginTop: '24px' }}>⚠️ <strong>AI Simulation Notice:</strong> These results are generated by synthetic AI personas based on psychological modeling. They represent projected behavioral trends — not actual human market demand, verified sales data, or financial guarantees.</div>
              </div>
            )}

            {exportingReport.type === 'chat' && (
              <div style={{ marginBottom: '48px' }}>
                <h2 style={{ fontSize: '24px', fontWeight: 'bold', color: '#0F172A', marginBottom: '24px', borderBottom: '2px solid #E2E8F0', paddingBottom: '8px' }}>Strategic Consultation Transcript</h2>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  {exportingReport.messages?.map((msg: any, i: number) => (
                    <div key={i} style={{ padding: '16px', borderRadius: '12px', background: msg.role === 'user' ? '#F1F5F9' : '#EEF2FF', border: msg.role === 'assistant' ? '1px solid #C7D2FE' : 'none', pageBreakInside: 'avoid' }}>
                      <div style={{ fontSize: '10px', fontWeight: 'bold', textTransform: 'uppercase', marginBottom: '4px', color: '#64748B' }}>{msg.role === 'user' ? 'Client Query' : 'AI Strategist'}</div>
                      <div style={{ fontSize: '14px', color: '#1E293B', whiteSpace: 'pre-wrap' }}>{msg.content}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div style={{ marginTop: '48px', paddingTop: '24px', borderTop: '2px solid #E2E8F0', textAlign: 'center' }}>
              <p style={{ fontSize: '12px', fontWeight: 'bold', color: '#0F172A' }}>Confidential Strategic Audit</p>
              <p style={{ fontSize: '10px', color: '#64748B', marginTop: '4px' }}>Prepared by {agencyName || 'ProductIntel AI'} • {new Date().getFullYear()}</p>
            </div>
          </div>
        </div>
      )}

      <style jsx global>{`
        @media print {
          body * { visibility: hidden; }
          #print-report, #print-report * { visibility: visible; }
          #print-report { position: absolute; left: 0; top: 0; width: 100%; }
          @page { size: A4; margin: 12mm; }
        }
      `}</style>
    </div>
  );
}