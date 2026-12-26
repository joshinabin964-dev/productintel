'use client';
import { useState, useEffect } from 'react';
import { supabase } from '../../../../lib/supabaseClient';

// 🔥 NEW: citation sanitizer (keeps [BRACKETED] slots, strips [[1]] junk)
const stripCitations = (s: string) => (s || '')
  .replace(/\s*\(\s*source\s*\[\[\d+\]\]\s*\)/gi, '')
  .replace(/\s*\(\s*source\s*\[\d+\]\s*\)/gi, '')
  .replace(/\[\[\d+\]\]/g, '')
  .replace(/\[\d+\]/g, '');
const sanitizeBrief = (b: any) => {
  if (!b) return b;
  const out = { ...b };
  if (out.story) out.story = stripCitations(out.story);
  if (Array.isArray(out.proof)) out.proof = out.proof.map(stripCitations);
  if (Array.isArray(out.plan)) out.plan = out.plan.map((w: any) => ({ ...w, actions: Array.isArray(w.actions) ? w.actions.map(stripCitations) : w.actions }));
  return out;
};

export default function BriefPrint() {
  const [brief, setBrief] = useState<any>(null);
  const [audit, setAudit] = useState<any>(null);
  const [competitors, setCompetitors] = useState<any[]>([]);
  const [crawl, setCrawl] = useState<any>(null);
  const [fixes, setFixes] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  
  const [agencyName, setAgencyName] = useState('');
  const [agencyLogo, setAgencyLogo] = useState<string | null>(null);
  const [preparedBy, setPreparedBy] = useState('');
  const [preparedFor, setPreparedFor] = useState('');
  const [productUrl, setProductUrl] = useState('');

  useEffect(() => {
    const loadData = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data: settings } = await supabase.from('agency_settings').select('*').eq('user_id', user.id).single();
      if (settings?.agency_name) { setAgencyName(settings.agency_name); setPreparedBy(settings.agency_name); }
      if (settings?.agency_logo) setAgencyLogo(settings.agency_logo);

      const [briefRes, auditRes, compRes, onbRes, fixesRes] = await Promise.all([
        fetch('/api/brief', { headers: { 'x-user-id': user.id } }),
        fetch('/api/website-audit', { headers: { 'x-user-id': user.id } }),
        fetch('/api/competitor-spy', { headers: { 'x-user-id': user.id } }),
        fetch('/api/onboarding', { headers: { 'x-user-id': user.id } }).catch(() => null),
        fetch('/api/growth-engine', { headers: { 'x-user-id': user.id } }),
      ]);

      if (briefRes.ok) setBrief(sanitizeBrief(await briefRes.json()));
      if (auditRes.ok) { const a = await auditRes.json(); if (Array.isArray(a) && a.length) setAudit(a[0]); }
      if (compRes.ok) { const c = await compRes.json(); if (Array.isArray(c)) setCompetitors(c.filter((x: any) => x.status === 'completed' || x.analysis)); }
      if (fixesRes.ok) setFixes(await fixesRes.json());

      let url = '';
      if (onbRes && onbRes.ok) { const o = await onbRes.json(); url = o?.product_url || ''; setProductUrl(url); }
      if (url) {
        const cr = await fetch('/api/crawl', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
        if (cr.ok) { const cd = await cr.json(); if (cd?.metrics) setCrawl(cd.metrics); }
      }

      setLoading(false);
    };
    loadData();
  }, []);

  useEffect(() => {
    const url = audit?.target_url;
    if (url && !crawl) {
      fetch('/api/crawl', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) })
        .then(r => r.ok ? r.json() : null)
        .then(d => { if (d?.metrics) setCrawl(d.metrics); })
        .catch(() => {});
    }
  }, [audit]);

  if (loading) return <div className="p-10 text-center">Loading report...</div>;

  const today = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const brandLabel = preparedBy || agencyName || 'ProductIntel AI Consultancy';

  const scores = audit?.scores || audit?.audit_data?.scores || {};
  const totalScore = scores.total || 0;
  const findings = audit?.audit_data?.findings || [];
  const sections = audit?.audit_data?.sections || {};

  const matchFinding = (kws: string[]) => findings.find(f => {
    const t = ((f.category || '') + ' ' + (f.finding || '')).toLowerCase();
    return kws.some(k => t.includes(k));
  });
  const statusOf = (f: any): 'fail' | 'warn' | 'unknown' => {
    if (!f) return 'unknown';
    return (f.risk === 'Critical' || f.risk === 'High') ? 'fail' : 'warn';
  };

  const seoItems = [
    { label: 'Meta Description', f: matchFinding(['meta', 'description']) },
    { label: 'H1 Tag', f: matchFinding(['h1', 'heading']) },
    { label: 'Image Alt Text', f: matchFinding(['alt', 'image alt']) },
    { label: 'Heading Hierarchy', f: matchFinding(['heading hierarchy', 'h2', 'h3']) },
  ];

  const ctaFinding = matchFinding(['cta', 'call to action', 'button']);
  const trustFinding = matchFinding(['trust', 'testimonial', 'badge', 'logo']);

  const priorityCounts = findings.reduce((acc: any, f: any) => { acc[f.risk] = (acc[f.risk] || 0) + 1; return acc; }, {});
  const pieData = [
    { name: 'Critical', value: priorityCounts['Critical'] || 0, color: '#ef4444' },
    { name: 'High', value: priorityCounts['High'] || 0, color: '#f59e0b' },
    { name: 'Medium', value: priorityCounts['Medium'] || 0, color: '#3b82f6' },
    { name: 'Low', value: priorityCounts['Low'] || 0, color: '#10b981' },
  ].filter(d => d.value > 0);

  const storyParagraphs = (brief?.story || '').replace(/\\n/g, '\n').split(/\n+/).map((p: string) => p.trim()).filter(Boolean);

  const Badge = ({ status }: { status: 'fail' | 'warn' | 'unknown' | 'pass' }) => {
    const map = {
      pass: { c: 'bg-emerald-100 text-emerald-700', t: '✓' },
      fail: { c: 'bg-red-100 text-red-700', t: '✗' },
      warn: { c: 'bg-amber-100 text-amber-700', t: '!' },
      unknown: { c: 'bg-slate-100 text-slate-400', t: '–' },
    }[status];
    return <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${map.c} print:border print:border-current`}>{map.t}</div>;
  };

  return (
    <>
      <style>{`
        @page { size: A4; margin: 0; }
        @media print {
          html, body {
            margin: 0 !important; padding: 0 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important; color-adjust: exact !important;
          }
          .no-print { display: none !important; }
          .page-break { break-after: page; }
          .avoid-break { break-inside: avoid; }
        }
      `}</style>

      <div className="bg-gray-100 min-h-screen py-10 print:bg-white print:p-0 print:m-0">
        
        <div className="max-w-[210mm] mx-auto mb-6 no-print">
          <div className="bg-white p-4 rounded-lg shadow-sm border border-slate-200 flex flex-col md:flex-row gap-4 items-end mb-4">
            <div className="flex-1 w-full">
              <label className="text-xs font-bold text-slate-500 uppercase">Prepared By (Your Name/Agency)</label>
              <input 
                value={preparedBy} 
                onChange={e => setPreparedBy(e.target.value)} 
                className="w-full mt-1 p-2 border border-slate-300 rounded text-sm" 
                placeholder="e.g. John Doe Consulting"
              />
            </div>
            <div className="flex-1 w-full">
              <label className="text-xs font-bold text-slate-500 uppercase">Prepared For (Client Name)</label>
              <input 
                value={preparedFor} 
                onChange={e => setPreparedFor(e.target.value)} 
                className="w-full mt-1 p-2 border border-slate-300 rounded text-sm" 
                placeholder="e.g. Acme Corp"
              />
            </div>
            <button onClick={() => window.print()} className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg shadow-lg whitespace-nowrap">
              🖨️ Save as PDF
            </button>
          </div>
          <button onClick={() => window.history.back()} className="text-slate-600 hover:text-slate-900 text-sm">← Back to Brief</button>
        </div>

        <div className="max-w-[210mm] mx-auto bg-white shadow-2xl print:shadow-none print:max-w-none">
          
          {/* PAGE 1: COVER */}
          <div className="h-[297mm] p-12 flex flex-col justify-between border-b-4 border-indigo-600 print:border-b-4 print:border-indigo-600 page-break">
            <div>
              {agencyLogo && <img src={agencyLogo} alt="Agency Logo" className="h-16 mb-8 object-contain" />}
              <div className="text-xs font-bold text-indigo-600 tracking-[0.2em] uppercase mb-4">Confidential Strategy Report</div>
              <h1 className="text-5xl font-extrabold text-slate-900 leading-tight mb-6">
                Strategic Growth &<br />Conversion Audit
              </h1>
              <p className="text-xl text-slate-600">Prepared for {preparedFor || 'your product'}'s next phase of scaling.</p>
            </div>
            <div className="space-y-4">
              <div className="flex justify-between border-t border-slate-200 pt-4">
                <span className="text-sm font-bold text-slate-500 uppercase">Date</span>
                <span className="text-sm font-medium text-slate-900">{today}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-4">
                <span className="text-sm font-bold text-slate-500 uppercase">Website Audited</span>
                <span className="text-sm font-medium text-slate-900 break-all text-right max-w-[60%]">{productUrl || audit?.target_url || '—'}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-4">
                <span className="text-sm font-bold text-slate-500 uppercase">Prepared By</span>
                <span className="text-sm font-medium text-slate-900">{brandLabel}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-4">
                <span className="text-sm font-bold text-slate-500 uppercase">Prepared For</span>
                <span className="text-sm font-medium text-slate-900">{preparedFor || '—'}</span>
              </div>
            </div>
          </div>

          {/* PAGE 2: EXECUTIVE SUMMARY */}
          <div className="p-12 min-h-[297mm] print:min-h-[297mm] page-break">
            <h2 className="text-3xl font-bold text-slate-900 mb-8 border-b-2 border-indigo-100 pb-4">1. Executive Summary</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center mb-8">
              {/* 🔥 FIX: Stray 79 number — changed to flex container so it doesn't float away in print */}
              <div className="flex flex-col items-center justify-center">
                <div className="relative w-32 h-32 flex items-center justify-center">
                  <svg className="absolute w-full h-full transform -rotate-90">
                    <circle cx="64" cy="64" r="56" stroke="#e2e8f0" strokeWidth="12" fill="none" />
                    <circle cx="64" cy="64" r="56" stroke={totalScore >= 70 ? '#10b981' : totalScore >= 40 ? '#f59e0b' : '#ef4444'} strokeWidth="12" fill="none" strokeDasharray={`${(totalScore / 100) * 351.86} 351.86`} strokeLinecap="round" />
                  </svg>
                  <span className="relative text-3xl font-black text-slate-900">{totalScore}</span>
                </div>
                <span className="text-xs font-bold text-slate-500 uppercase mt-2">Overall Health</span>
              </div>
              <div className="md:col-span-2 space-y-3">
                {storyParagraphs.map((p: string, i: number) => <p key={i} className="text-sm md:text-base text-slate-700 leading-relaxed">{p}</p>)}
              </div>
            </div>
            
            <div className="mt-16 bg-slate-50 p-8 rounded-xl border border-slate-200 avoid-break">
              <h3 className="text-sm font-bold text-indigo-600 uppercase tracking-wider mb-4">The Proof (Data Sources)</h3>
              <ul className="space-y-3">
                {brief?.proof?.map((point: string, i: number) => (
                  <li key={i} className="flex gap-3 text-slate-700">
                    <span className="text-indigo-500 font-bold mt-1">✓</span> {point}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* PAGE 3: TOP 3 PRIORITY FIXES */}
          {fixes?.fixes && fixes.fixes.length > 0 && (
            <div className="p-12 min-h-[297mm] print:min-h-[297mm] page-break">
              <h2 className="text-3xl font-bold text-slate-900 mb-8 border-b-2 border-indigo-100 pb-4">Top 3 Priority Fixes</h2>
              <p className="text-sm text-slate-600 mb-8">Ranked by business impact. Each fix includes evidence from your live site and a ready-to-copy asset.</p>
              
              <div className="space-y-8">
                {fixes.fixes.slice(0, 3).map((fix: any, i: number) => (
                  <div key={i} className="avoid-break border border-slate-200 rounded-xl p-6 bg-white shadow-sm">
                    <div className="flex items-center justify-between mb-4 border-b border-slate-100 pb-3">
                      <h3 className="text-xl font-bold text-slate-900">Fix #{i + 1}: {fix.title}</h3>
                      <div className="flex gap-1 flex-wrap justify-end">
                        {fix.sources?.map((s: string) => (
                          <span key={s} className="text-[10px] font-bold bg-indigo-100 text-indigo-700 px-2 py-1 rounded uppercase">{s}</span>
                        ))}
                      </div>
                    </div>
                    
                    <div className="mb-4">
                      <div className="text-xs font-bold text-amber-800 uppercase mb-1 flex items-center gap-1">
                        <span>💡</span> Why this matters to your business
                      </div>
                      <p className="text-sm text-slate-700 bg-amber-50 p-3 rounded border border-amber-100">{fix.before}</p>
                    </div>

                    <div className="mb-4">
                      <div className="text-xs font-bold text-slate-500 uppercase mb-1">Evidence from your page</div>
                      <ul className="list-disc ml-5 text-sm text-slate-700 space-y-1">
                        {fix.evidence?.map((quote: string, j: number) => <li key={j}>"{quote}"</li>)}
                      </ul>
                    </div>

                    <div className="mb-4">
                      <div className="text-xs font-bold text-emerald-800 uppercase mb-1 flex items-center gap-1">
                        <span>✅</span> Recommended Action
                      </div>
                      <p className="text-sm font-bold text-slate-900 bg-emerald-50 p-3 rounded border border-emerald-100">{fix.after}</p>
                    </div>

                    {fix.copy_ready && (
                      <div>
                        <div className="text-xs font-bold text-slate-500 uppercase mb-1 flex items-center gap-1">
                          <span>📋</span> Ready-to-Copy Asset
                        </div>
                        <div className="bg-slate-900 text-emerald-400 font-mono text-sm p-3 rounded border border-slate-700 break-words">
                          {fix.copy_ready}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* PAGE 4: WEBSITE PERFORMANCE + SEO */}
          <div className="p-12 min-h-[297mm] print:min-h-[297mm] page-break">
            <h2 className="text-3xl font-bold text-slate-900 mb-8 border-b-2 border-indigo-100 pb-4">2. Website Performance</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-12">
              {[
                { label: 'Performance', score: scores.performance, color: 'bg-blue-500' },
                { label: 'SEO', score: scores.seo, color: 'bg-emerald-500' },
                { label: 'Accessibility', score: scores.accessibility, color: 'bg-purple-500' },
              ].map((m, i) => (
                <div key={i} className="p-4 bg-slate-50 rounded-lg border border-slate-100 avoid-break">
                  <div className="flex justify-between items-center mb-2"><span className="text-xs font-bold text-slate-600 uppercase">{m.label}</span><span className="text-lg font-black text-slate-900">{m.score ?? 'N/A'}</span></div>
                  <div className="w-full bg-slate-200 rounded-full h-2"><div className={`${m.color} h-2 rounded-full transition-all`} style={{ width: `${m.score || 0}%` }}></div></div>
                </div>
              ))}
            </div>

            <h2 className="text-3xl font-bold text-slate-900 mb-8 border-b-2 border-indigo-100 pb-4">3. On-Page SEO Audit</h2>
            <p className="text-xs text-slate-500 mb-6">✓/✗/! only appear where the audit flagged an issue. "–" = not assessed by this scan.</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {seoItems.map((it, i) => (
                <div key={i} className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg border border-slate-100 avoid-break">
                  <Badge status={statusOf(it.f)} />
                  <span className="text-sm font-medium text-slate-700">{it.label}</span>
                  {it.f && <span className="ml-auto text-[10px] font-bold text-slate-400 uppercase">{it.f.risk}</span>}
                </div>
              ))}
            </div>
          </div>

          {/* PAGE 5: UI/UX + CONVERSION */}
          <div className="p-12 min-h-[297mm] print:min-h-[297mm] page-break">
            {/* 🔥 FIX: Hide UI/UX section entirely if no screenshots or text data exist */}
            {(() => {
              const hasDesktop = crawl?.pageScreenshotDesktop || (sections['2_ui'] && sections['2_ui'] !== 'Data unavailable' && !/not measured/i.test(sections['2_ui']));
              const hasMobile = crawl?.pageScreenshotMobile || (sections['10_responsive'] && sections['10_responsive'] !== 'Data unavailable' && !/not measured/i.test(sections['10_responsive']));
              if (!hasDesktop && !hasMobile) return null;
              return (
                <>
                  <h2 className="text-3xl font-bold text-slate-900 mb-8 border-b-2 border-indigo-100 pb-4">4. UI/UX Analysis</h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-12">
                    {hasDesktop && (
                      <div className="avoid-break">
                        <h3 className="text-xs font-bold text-slate-500 uppercase mb-2">Desktop (1024px)</h3>
                        <div className="aspect-video bg-slate-100 rounded-lg overflow-hidden border border-slate-200 flex items-center justify-center">
                          {crawl?.pageScreenshotDesktop ? <img src={crawl.pageScreenshotDesktop} alt="Desktop" className="w-full h-full object-cover" /> : <span className="text-slate-400 text-sm p-4 text-center">Screenshot unavailable.</span>}
                        </div>
                        {sections['2_ui'] && sections['2_ui'] !== 'Data unavailable' && !/not measured/i.test(sections['2_ui']) && <p className="text-xs text-slate-600 mt-2">{sections['2_ui']}</p>}
                      </div>
                    )}
                    {hasMobile && (
                      <div className="avoid-break">
                        <h3 className="text-xs font-bold text-slate-500 uppercase mb-2">Mobile (375px)</h3>
                        <div className="aspect-[9/16] max-h-[300px] bg-slate-100 rounded-lg overflow-hidden border border-slate-200 mx-auto w-full max-w-[200px] flex items-center justify-center">
                          {crawl?.pageScreenshotMobile ? <img src={crawl.pageScreenshotMobile} alt="Mobile" className="w-full h-full object-cover" /> : <span className="text-slate-400 text-xs p-4 text-center">Screenshot unavailable.</span>}
                        </div>
                        {sections['10_responsive'] && sections['10_responsive'] !== 'Data unavailable' && !/not measured/i.test(sections['10_responsive']) && <p className="text-xs text-slate-600 mt-2">{sections['10_responsive']}</p>}
                      </div>
                    )}
                  </div>
                </>
              );
            })()}

            <h2 className="text-3xl font-bold text-slate-900 mb-8 border-b-2 border-indigo-100 pb-4">5. Conversion Optimization</h2>
            <div className="mb-4 avoid-break">
              <div className="flex justify-between text-xs font-bold text-slate-700 mb-1"><span>Content Score</span><span className="text-indigo-600">{scores.content ?? 'N/A'}/100</span></div>
              <div className="w-full bg-slate-100 rounded-full h-2"><div className="bg-indigo-500 h-2 rounded-full" style={{ width: `${scores.content || 0}%` }}></div></div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className={`p-3 rounded-lg border ${ctaFinding ? 'bg-amber-50 border-amber-200' : 'bg-slate-50 border-slate-100'} avoid-break`}>
                <div className="text-xs font-bold text-slate-700 mb-1">CTA</div>
                <div className="text-xs text-slate-600">{ctaFinding ? ctaFinding.finding : 'No CTA issue flagged in this scan.'}</div>
              </div>
              <div className={`p-3 rounded-lg border ${trustFinding ? 'bg-amber-50 border-amber-200' : 'bg-slate-50 border-slate-100'} avoid-break`}>
                <div className="text-xs font-bold text-slate-700 mb-1">Trust Signals</div>
                <div className="text-xs text-slate-600">{trustFinding ? trustFinding.finding : 'No trust-signal issue flagged in this scan.'}</div>
              </div>
            </div>
          </div>

          {/* PAGE 6: CONTENT + COMPETITOR (expanded) */}
          <div className="p-12 min-h-[297mm] print:min-h-[297mm] page-break">
            <h2 className="text-3xl font-bold text-slate-900 mb-8 border-b-2 border-indigo-100 pb-4">6. Content Analysis</h2>
            <div className="space-y-3 mb-12">
              {sections['14_content'] && sections['14_content'] !== 'Data unavailable' && (
                <div className="p-4 bg-slate-50 rounded-lg border border-slate-100 avoid-break"><h3 className="text-sm font-bold text-slate-900 mb-1">Value Proposition</h3><p className="text-sm text-slate-700">{sections['14_content']}</p></div>
              )}
              {sections['15_footer'] && sections['15_footer'] !== 'Data unavailable' && (
                <div className="p-4 bg-slate-50 rounded-lg border border-slate-100 avoid-break"><h3 className="text-sm font-bold text-slate-900 mb-1">Footer</h3><p className="text-sm text-slate-700">{sections['15_footer']}</p></div>
              )}
              {(!sections['14_content'] || sections['14_content'] === 'Data unavailable') && (!sections['15_footer'] || sections['15_footer'] === 'Data unavailable') && (
                <p className="text-sm text-slate-500">No content analysis captured — run a fresh audit with the text crawler enabled.</p>
              )}
            </div>

            {competitors.length > 0 && (
              <>
                <h2 className="text-3xl font-bold text-slate-900 mb-8 border-b-2 border-indigo-100 pb-4">7. Competitor Comparison</h2>
                <div className="space-y-5">
                  {competitors.slice(0, 3).map((comp, i) => {
                    const a = comp.analysis || {};
                    const feats = Array.isArray(a.core_features) ? a.core_features.filter((f: string) => f && !/not stated|not publicly/i.test(f)) : [];
                    const flaws = Array.isArray(a.fatal_flaws) ? a.fatal_flaws.filter((f: string) => f && !/not stated/i.test(f)) : [];
                    return (
                      <div key={i} className="p-4 md:p-5 bg-slate-50 rounded-xl border border-slate-200 avoid-break">
                        <div className="font-bold text-slate-900 mb-3 text-sm md:text-base break-all">{comp.name || comp.url}</div>
                        {a.data_source === 'search-fallback' && (
                          <div className="mb-3 p-2 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg text-[10px]">📡 Direct site access blocked — built from public articles/reviews.</div>
                        )}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <div className="text-xs font-bold text-indigo-600 uppercase mb-1">💰 Pricing Model</div>
                            <p className="text-xs text-slate-700 bg-white p-2 rounded border border-slate-100">{a.pricing_summary || 'Not publicly available.'}</p>
                          </div>
                          <div>
                            <div className="text-xs font-bold text-indigo-600 uppercase mb-1">🔑 Core Features</div>
                            {feats.length > 0 ? (
                              <ul className="list-disc ml-4 text-xs text-slate-700 space-y-0.5">{feats.map((f: string, j: number) => <li key={j}>{f}</li>)}</ul>
                            ) : <p className="text-xs text-slate-400">Not stated.</p>}
                          </div>
                          {/* 🔥 FIX: Only render Fatal Flaws if there are actual flaws */}
                          {flaws.length > 0 && (
                            <div className="md:col-span-2">
                              <div className="text-xs font-bold text-red-600 uppercase mb-1">💣 Fatal Flaws</div>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">{flaws.map((f: string, j: number) => <div key={j} className="bg-red-50 border border-red-100 p-2 rounded text-xs text-red-800">⚠️ {f}</div>)}</div>
                            </div>
                          )}
                          {a.kill_shot && (
                            <div className="md:col-span-2 bg-emerald-50 border border-emerald-200 p-3 rounded-lg">
                              <div className="text-xs font-bold text-emerald-800 uppercase mb-1">⚔️ The Kill Shot</div>
                              <p className="text-xs text-emerald-900 font-medium">{a.kill_shot}</p>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* PAGE 7: TECHNICAL + PRIORITY */}
          <div className="p-12 min-h-[297mm] print:min-h-[297mm] page-break">
            {/* 🔥 FIX: Hide "Not assessed" badges and hide section if all are unknown */}
            {(() => {
              const techItems = [
                { label: 'HTTPS', status: (audit.target_url || '').startsWith('https') ? 'pass' : 'fail' },
                { label: 'Fast Load', status: (scores.performance || 0) >= 50 ? 'pass' : (scores.performance || 0) > 0 ? 'warn' : 'unknown' },
                { label: 'Mobile Friendly', status: 'unknown' },
                { label: 'No Mixed Content', status: 'unknown' },
              ].filter(item => item.status !== 'unknown');

              if (techItems.length === 0) return null;

              return (
                <>
                  <h2 className="text-3xl font-bold text-slate-900 mb-8 border-b-2 border-indigo-100 pb-4">8. Technical & Mobile Audit</h2>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-12">
                    {techItems.map((item, i) => (
                      <div key={i} className={`p-3 rounded-lg border text-center ${item.status === 'pass' ? 'bg-emerald-50 border-emerald-200' : item.status === 'fail' ? 'bg-red-50 border-red-200' : item.status === 'warn' ? 'bg-amber-50 border-amber-200' : 'bg-slate-50 border-slate-100'} avoid-break`}>
                        <div className={`text-lg font-bold mb-1 ${item.status === 'pass' ? 'text-emerald-700' : item.status === 'fail' ? 'text-red-700' : item.status === 'warn' ? 'text-amber-700' : 'text-slate-400'}`}>{item.status === 'pass' ? '✓' : item.status === 'fail' ? '✗' : item.status === 'warn' ? '!' : '–'}</div>
                        <div className="text-xs font-medium text-slate-700">{item.label}</div>
                      </div>
                    ))}
                  </div>
                </>
              );
            })()}

            {findings.length > 0 && (
              <>
                <h2 className="text-3xl font-bold text-slate-900 mb-8 border-b-2 border-indigo-100 pb-4">9. Priority Issues</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                  <div className="h-48 avoid-break">
                    <div className="flex items-center justify-center h-full">
                      <div className="relative w-40 h-40">
                        <svg className="w-full h-full transform -rotate-90">
                          {pieData.map((entry, i) => {
                            const total = pieData.reduce((sum, d) => sum + d.value, 0);
                            const offset = pieData.slice(0, i).reduce((sum, d) => sum + d.value, 0);
                            const dashArray = `${(entry.value / total) * 351.86} 351.86`;
                            const dashOffset = -(offset / total) * 351.86;
                            return <circle key={i} cx="80" cy="80" r="56" stroke={entry.color} strokeWidth="24" fill="none" strokeDasharray={dashArray} strokeDashoffset={dashOffset} />;
                          })}
                        </svg>
                        <div className="absolute inset-0 flex items-center justify-center">
                          <div className="text-center">
                            <div className="text-2xl font-black text-slate-900">{findings.length}</div>
                            <div className="text-[10px] text-slate-500 uppercase">Issues</div>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="flex justify-center gap-4 mt-4 text-[10px]">
                      {pieData.map((d, i) => <div key={i} className="flex items-center gap-1"><div className="w-3 h-3 rounded" style={{ backgroundColor: d.color }}></div><span>{d.name}: {d.value}</span></div>)}
                    </div>
                  </div>
                  <div className="space-y-2">
                    {findings.slice(0, 3).map((f: any, i: number) => (
                      <div key={i} className="p-3 bg-red-50 border border-red-100 rounded-lg avoid-break"><div className="text-xs font-bold text-red-900 mb-1">{f.risk} Risk</div><div className="text-xs text-red-800">{f.finding}</div></div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* PAGE 8: 30-DAY ACTION PLAN */}
          <div className="p-12 min-h-[297mm] print:min-h-[297mm]">
            <h2 className="text-3xl font-bold text-slate-900 mb-8 border-b-2 border-indigo-100 pb-4">10. 30-Day Action Plan</h2>
            <div className="space-y-8">
              {brief?.plan?.map((week: any, i: number) => (
                <div key={i} className="flex gap-6 avoid-break">
                  <div className="w-24 flex-shrink-0">
                    <div className="text-sm font-bold text-indigo-600 uppercase">{week.week}</div>
                  </div>
                  <div className="flex-1 border-l-2 border-slate-100 pl-6">
                    <h3 className="text-lg font-bold text-slate-900 mb-3">{week.focus}</h3>
                    <ul className="space-y-2">
                      {week.actions?.map((action: string, j: number) => (
                        <li key={j} className="text-slate-700 flex gap-2 text-sm">
                          <span className="text-slate-400">•</span> {action}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              ))}
            </div>
            
            <div className="mt-20 pt-8 border-t border-slate-200 text-center">
              <p className="text-xs text-slate-400">Prepared by {brandLabel} for {preparedFor || 'Client'}. Confidential.</p>
              <p className="text-[10px] text-slate-300 mt-1">This report was generated using AI analysis. Verify critical data points before making financial decisions.</p>
            </div>
          </div>

        </div>
      </div>
    </>
  );
}