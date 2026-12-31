'use client';
import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from 'recharts';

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

export default function ConsultantBrief() {
  const [brief, setBrief] = useState<any>(null);
  const [audit, setAudit] = useState<any>(null);
  const [competitors, setCompetitors] = useState<any[]>([]);
  const [crawl, setCrawl] = useState<any>(null);
  const [fixes, setFixes] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const [progress, setProgress] = useState<any[]>([]);
  const [weekStart, setWeekStart] = useState('');
  const [calls, setCalls] = useState(0);
  const [bookings, setBookings] = useState(0);
  const [notes, setNotes] = useState('');
  const [savingProgress, setSavingProgress] = useState(false);

  useEffect(() => { loadData(); }, []);

  const loadData = async () => {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }
    try {
      const [briefRes, auditRes, compRes, onbRes, fixesRes] = await Promise.all([
        fetch('/api/brief', { headers: { 'x-user-id': user.id } }),
        fetch('/api/website-audit', { headers: { 'x-user-id': user.id } }),
        fetch('/api/competitor-spy', { headers: { 'x-user-id': user.id } }),
        fetch('/api/onboarding', { headers: { 'x-user-id': user.id } }).catch(() => null),
        fetch('/api/growth-engine', { headers: { 'x-user-id': user.id } }).catch(() => null),
      ]);
      if (briefRes.ok) setBrief(sanitizeBrief(await briefRes.json()));
      if (auditRes.ok) { const a = await auditRes.json(); if (Array.isArray(a) && a.length) setAudit(a[0]); }
      if (compRes.ok) { const c = await compRes.json(); if (Array.isArray(c)) setCompetitors(c.filter((x: any) => x.status === 'completed' || x.analysis)); }
      if (fixesRes && fixesRes.ok) { const f = await fixesRes.json(); if (f?.fixes) setFixes(f); }

      let url = '';
      if (onbRes && onbRes.ok) { const o = await onbRes.json(); url = o?.product_url || ''; }
      if (!url && auditRes.ok) url = '';
      if (url) {
        const cr = await fetch('/api/crawl', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
        if (cr.ok) { const cd = await cr.json(); if (cd?.metrics) setCrawl(cd.metrics); }
      }
    } catch (e) { console.error('Brief load error:', e); }
    finally { setLoading(false); }
  };

  useEffect(() => {
    const url = audit?.target_url;
    if (url && !crawl) {
      fetch('/api/crawl', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) })
        .then(r => r.ok ? r.json() : null)
        .then(d => { if (d?.metrics) setCrawl(d.metrics); })
        .catch(() => {});
    }
  }, [audit]);

  useEffect(() => {
    const url = audit?.target_url;
    if (url) {
      fetch(`/api/progress?url=${encodeURIComponent(url)}`)
        .then(r => r.ok ? r.json() : null)
        .then(d => { if (d?.data) setProgress(d.data); })
        .catch(() => {});
    }
  }, [audit]);

  const handleGenerate = async () => {
    setGenerating(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const res = await fetch('/api/brief', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-user-id': user.id }, body: JSON.stringify({}) });
    const data = await res.json();
    if (res.ok) setBrief(sanitizeBrief(data)); else alert(data.error || 'Generation failed. Run an Audit or Spy first.');
    setGenerating(false);
  };

  const handleCopy = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const handleSaveProgress = async () => {
    if (!audit?.target_url || !weekStart) { alert('Enter a week start date.'); return; }
    setSavingProgress(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSavingProgress(false); return; }
    const res = await fetch('/api/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-user-id': user.id },
      body: JSON.stringify({ target_url: audit.target_url, week_start: weekStart, calls, bookings, notes })
    });
    if (res.ok) {
      alert('Progress saved!');
      setWeekStart(''); setCalls(0); setBookings(0); setNotes('');
      const pr = await fetch(`/api/progress?url=${encodeURIComponent(audit.target_url)}`);
      if (pr.ok) { const pd = await pr.json(); if (pd?.data) setProgress(pd.data); }
    } else {
      const d = await res.json();
      alert(d.error || 'Failed to save.');
    }
    setSavingProgress(false);
  };

  if (loading) return <div className="p-8 text-center text-slate-500">Loading Brief...</div>;

  const scores = audit?.scores || audit?.audit_data?.scores || {};
  const totalScore = scores.total || 0;
  const findings = audit?.audit_data?.findings || [];
  const sections = audit?.audit_data?.sections || {};
  const reachability = audit?.audit_data?.reachability || {};
  const reviewHelper = audit?.audit_data?.review_helper || null;
  const weeklyActions = audit?.audit_data?.weekly_actions || [];

  // 🔥 DYNAMIC NUMBERING: count only the sections that actually render, so no gaps like "9 → 14".
  const show1 = !!brief;
  const show2 = scores && Object.keys(scores).length > 0;
  const show3 = !!audit;
  const show4 = !!audit;
  const show5 = !!audit;
  const show6 = !!audit;
  const show7 = competitors.length > 0;
  const show8 = !!audit;
  const show9 = findings.length > 0;
  
  // 🔥 SAFETY TWEAK: Only show Section 10 if plan is an array AND has items. Prevents empty white box.
  const show10 = Array.isArray(brief?.plan) && brief.plan.length > 0;
  
  const show11 = Object.keys(reachability).length > 0 && !!reachability.phone_visible;
  const show12 = !!reviewHelper;
  const show13 = weeklyActions.length > 0;
  const show14 = !!audit?.target_url;
  const order: [string, boolean][] = [
    ['1', show1], ['2', show2], ['3', show3], ['4', show4], ['5', show5], ['6', show6],
    ['7', show7], ['8', show8], ['9', show9], ['10', show10], ['11', show11], ['12', show12],
    ['13', show13], ['14', show14],
  ];
  const NUM: Record<string, number> = {};
  let n = 0;
  order.forEach(([k, s]) => { if (s) { n++; NUM[k] = n; } });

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
  const topFixes = fixes?.fixes ? [...fixes.fixes].sort((a: any, b: any) => (b.confidence || 0) - (a.confidence || 0)).slice(0, 3) : [];

  const Badge = ({ status }: { status: 'fail' | 'warn' | 'unknown' | 'pass' }) => {
    const map = {
      pass: { c: 'bg-emerald-100 text-emerald-700', t: '✓' },
      fail: { c: 'bg-red-100 text-red-700', t: '✗' },
      warn: { c: 'bg-amber-100 text-amber-700', t: '!' },
      unknown: { c: 'bg-slate-100 text-slate-400', t: '–' },
    }[status];
    return <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${map.c}`}>{map.t}</div>;
  };

  return (
    <div className="p-4 md:p-8 max-w-6xl mx-auto space-y-6 md:space-y-8">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900">📋 Consultant Brief</h1>
          <p className="text-slate-600 mt-1 text-sm">Your evidence-based growth strategy.</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <button onClick={() => window.open('/dashboard/brief/print', '_blank')} className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold rounded-lg transition shadow-sm flex items-center justify-center gap-2">📄 Download PDF</button>
          <button onClick={handleGenerate} disabled={generating} className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold rounded-lg transition disabled:opacity-50 flex items-center justify-center gap-2">{generating ? 'Regenerating...' : '🔄 Refresh'}</button>
        </div>
      </div>

      {!brief && !audit && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 md:p-12 text-center">
          <div className="text-5xl mb-4">📋</div>
          <h2 className="text-xl font-bold text-slate-900 mb-2">No Data Yet</h2>
          <p className="text-slate-600 max-w-lg mx-auto mb-6 text-sm">Run an Audit and generate a Brief to see your full report.</p>
          <button onClick={handleGenerate} disabled={generating} className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition disabled:opacity-50">{generating ? 'Writing Brief...' : '📝 Generate My Brief'}</button>
        </div>
      )}

      {/* 1. EXECUTIVE SUMMARY */}
      {show1 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-8 shadow-sm">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg md:text-xl font-bold text-slate-900 flex items-center gap-2"><span className="text-indigo-600">{NUM['1']}.</span> Executive Summary</h2>
            <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-1 rounded-full uppercase">AI-Generated</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
            <div className="flex flex-col items-center justify-center">
              <div className="relative w-32 h-32">
                <svg className="w-full h-full transform -rotate-90"><circle cx="64" cy="64" r="56" stroke="#e2e8f0" strokeWidth="12" fill="none" /><circle cx="64" cy="64" r="56" stroke={totalScore >= 70 ? '#10b981' : totalScore >= 40 ? '#f59e0b' : '#ef4444'} strokeWidth="12" fill="none" strokeDasharray={`${(totalScore / 100) * 351.86} 351.86`} strokeLinecap="round" /></svg>
                <div className="absolute inset-0 flex items-center justify-center"><span className="text-3xl font-black text-slate-900">{totalScore}</span></div>
              </div>
              <span className="text-xs font-bold text-slate-500 uppercase mt-2">Overall Health</span>
            </div>
            <div className="md:col-span-2 space-y-3">
              {storyParagraphs.map((p: string, i: number) => <p key={i} className="text-sm md:text-base text-slate-700 leading-relaxed">{p}</p>)}
            </div>
          </div>
        </div>
      )}

      {/* TOP 3 PRIORITY FIXES (unnumbered highlight) */}
      {topFixes.length > 0 && (
        <div className="bg-white border-2 border-indigo-200 rounded-xl p-4 md:p-8 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-lg md:text-xl font-bold text-slate-900 flex items-center gap-2">🔥 Top 3 Priority Fixes</h2>
            <span className="text-[10px] font-bold text-indigo-700 bg-indigo-100 px-2 py-1 rounded-full uppercase">Ranked by impact</span>
          </div>
          <p className="text-xs text-slate-500 mb-6">Plain English. Each fix is grounded in your live page, with a paste-ready asset.</p>
          <div className="space-y-5">
            {topFixes.map((fix: any, i: number) => (
              <div key={i} className="border border-slate-200 rounded-xl p-4 md:p-5 bg-slate-50/50">
                <div className="flex items-start justify-between gap-2 mb-3">
                  <h3 className="text-base md:text-lg font-bold text-slate-900">Fix #{i + 1}: {fix.title}</h3>
                  <div className="flex gap-1 flex-wrap justify-end flex-shrink-0">
                    {fix.sources?.map((s: string) => <span key={s} className="text-[9px] font-bold bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded uppercase">{s}</span>)}
                  </div>
                </div>
                <div className="bg-amber-50 border border-amber-100 rounded-lg p-3 mb-3">
                  <div className="text-[10px] font-bold text-amber-800 uppercase mb-1">💡 Why this matters to your business</div>
                  <p className="text-sm text-amber-900">{fix.before}</p>
                </div>
                {fix.evidence?.length > 0 && (
                  <div className="bg-white border border-slate-100 rounded-lg p-3 mb-3">
                    <div className="text-[10px] font-bold text-slate-500 uppercase mb-1">Evidence from your page</div>
                    <ul className="list-disc ml-4 text-xs text-slate-700 space-y-1">
                      {fix.evidence.map((q: string, j: number) => <li key={j}>"{q}"</li>)}
                    </ul>
                  </div>
                )}
                <div className="bg-emerald-50 border border-emerald-100 rounded-lg p-3 mb-3">
                  <div className="text-[10px] font-bold text-emerald-700 uppercase mb-1">✅ What to do next</div>
                  <p className="text-sm font-bold text-emerald-900">{fix.after}</p>
                </div>
                {fix.copy_ready && (
                  <div className="bg-slate-900 rounded-lg p-3 relative">
                    <div className="text-[10px] font-bold text-slate-400 uppercase mb-1">📋 Ready-to-copy asset</div>
                    <div className="text-sm font-mono text-emerald-400 break-words pr-10">{fix.copy_ready}</div>
                    <button onClick={() => handleCopy(fix.copy_ready, i)} className="absolute top-3 right-3 p-1.5 bg-slate-700 hover:bg-slate-600 text-white rounded transition" title="Copy">
                      {copiedIndex === i ? <span className="text-[10px] font-bold text-emerald-400">✓</span> : <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2. WEBSITE PERFORMANCE */}
      {show2 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-8 shadow-sm">
          <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-6 flex items-center gap-2"><span className="text-indigo-600">{NUM['2']}.</span> Website Performance</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              { label: 'Performance', score: scores.performance, color: 'bg-blue-500' },
              { label: 'SEO', score: scores.seo, color: 'bg-emerald-500' },
              { label: 'Accessibility', score: scores.accessibility, color: 'bg-purple-500' },
            ].map((m, i) => (
              <div key={i} className="p-4 bg-slate-50 rounded-lg border border-slate-100">
                <div className="flex justify-between items-center mb-2"><span className="text-xs font-bold text-slate-600 uppercase">{m.label}</span><span className="text-lg font-black text-slate-900">{m.score ?? 'N/A'}</span></div>
                <div className="w-full bg-slate-200 rounded-full h-2"><div className={`${m.color} h-2 rounded-full transition-all`} style={{ width: `${m.score || 0}%` }}></div></div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. ON-PAGE SEO AUDIT */}
      {show3 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-8 shadow-sm">
          <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-2 flex items-center gap-2"><span className="text-indigo-600">{NUM['3']}.</span> On-Page SEO Audit</h2>
          <p className="text-xs text-slate-500 mb-6">✓/✗/! only appear where the audit flagged an issue. "–" = not assessed by this scan.</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {seoItems.map((it, i) => (
              <div key={i} className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg border border-slate-100">
                <Badge status={statusOf(it.f)} />
                <span className="text-sm font-medium text-slate-700">{it.label}</span>
                {it.f && <span className="ml-auto text-[10px] font-bold text-slate-400 uppercase">{it.f.risk}</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. UI/UX ANALYSIS */}
      {show4 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-8 shadow-sm">
          <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-6 flex items-center gap-2"><span className="text-indigo-600">{NUM['4']}.</span> UI/UX Analysis</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <h3 className="text-xs font-bold text-slate-500 uppercase mb-2">Desktop (1024px)</h3>
              <div className="aspect-video bg-slate-100 rounded-lg overflow-hidden border border-slate-200 flex items-center justify-center">
                {crawl?.pageScreenshotDesktop ? <img src={crawl.pageScreenshotDesktop} alt="Desktop" className="w-full h-full object-cover" /> : <span className="text-slate-400 text-sm p-4 text-center">Screenshot unavailable.</span>}
              </div>
              {sections['2_ui'] && sections['2_ui'] !== 'Data unavailable' && <p className="text-xs text-slate-600 mt-2">{sections['2_ui']}</p>}
            </div>
            <div>
              <h3 className="text-xs font-bold text-slate-500 uppercase mb-2">Mobile (375px)</h3>
              <div className="aspect-[9/16] max-h-[300px] bg-slate-100 rounded-lg overflow-hidden border border-slate-200 mx-auto w-full max-w-[200px] flex items-center justify-center">
                {crawl?.pageScreenshotMobile ? <img src={crawl.pageScreenshotMobile} alt="Mobile" className="w-full h-full object-cover" /> : <span className="text-slate-400 text-xs p-4 text-center">Screenshot unavailable.</span>}
              </div>
              {sections['10_responsive'] && sections['10_responsive'] !== 'Data unavailable' && <p className="text-xs text-slate-600 mt-2">{sections['10_responsive']}</p>}
            </div>
          </div>
        </div>
      )}

      {/* 5. CONVERSION OPTIMIZATION */}
      {show5 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-8 shadow-sm">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg md:text-xl font-bold text-slate-900 flex items-center gap-2"><span className="text-indigo-600">{NUM['5']}.</span> Conversion Optimization</h2>
            <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-1 rounded-full uppercase">From Audit</span>
          </div>
          <div className="mb-4">
            <div className="flex justify-between text-xs font-bold text-slate-700 mb-1"><span>Content Score</span><span className="text-indigo-600">{scores.content ?? 'N/A'}/100</span></div>
            <div className="w-full bg-slate-100 rounded-full h-2"><div className="bg-indigo-500 h-2 rounded-full" style={{ width: `${scores.content || 0}%` }}></div></div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className={`p-3 rounded-lg border ${ctaFinding ? 'bg-amber-50 border-amber-200' : 'bg-slate-50 border-slate-100'}`}>
              <div className="text-xs font-bold text-slate-700 mb-1">CTA</div>
              <div className="text-xs text-slate-600">{ctaFinding ? ctaFinding.finding : 'No CTA issue flagged in this scan.'}</div>
            </div>
            <div className={`p-3 rounded-lg border ${trustFinding ? 'bg-amber-50 border-amber-200' : 'bg-slate-50 border-slate-100'}`}>
              <div className="text-xs font-bold text-slate-700 mb-1">Trust Signals</div>
              <div className="text-xs text-slate-600">{trustFinding ? trustFinding.finding : 'No trust-signal issue flagged in this scan.'}</div>
            </div>
          </div>
        </div>
      )}

      {/* 6. CONTENT ANALYSIS */}
      {show6 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-8 shadow-sm">
          <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-6 flex items-center gap-2"><span className="text-indigo-600">{NUM['6']}.</span> Content Analysis</h2>
          <div className="space-y-3">
            {sections['14_content'] && sections['14_content'] !== 'Data unavailable' && (
              <div className="p-4 bg-slate-50 rounded-lg border border-slate-100"><h3 className="text-sm font-bold text-slate-900 mb-1">Value Proposition</h3><p className="text-sm text-slate-700">{sections['14_content']}</p></div>
            )}
            {sections['15_footer'] && sections['15_footer'] !== 'Data unavailable' && (
              <div className="p-4 bg-slate-50 rounded-lg border border-slate-100"><h3 className="text-sm font-bold text-slate-900 mb-1">Footer</h3><p className="text-sm text-slate-700">{sections['15_footer']}</p></div>
            )}
            {(!sections['14_content'] || sections['14_content'] === 'Data unavailable') && (!sections['15_footer'] || sections['15_footer'] === 'Data unavailable') && (
              <p className="text-sm text-slate-500">No content analysis captured — run a fresh audit with the text crawler enabled.</p>
            )}
          </div>
        </div>
      )}

      {/* 7. COMPETITOR COMPARISON */}
      {show7 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-8 shadow-sm">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg md:text-xl font-bold text-slate-900 flex items-center gap-2"><span className="text-indigo-600">{NUM['7']}.</span> Competitor Comparison</h2>
            <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-1 rounded-full uppercase">AI Synthesis of Live Search</span>
          </div>
          <div className="space-y-5">
            {competitors.slice(0, 3).map((comp, i) => {
              const a = comp.analysis || {};
              const feats = Array.isArray(a.core_features) ? a.core_features.filter((f: string) => f && !/not stated|not publicly/i.test(f)) : [];
              const flaws = Array.isArray(a.fatal_flaws) ? a.fatal_flaws.filter((f: string) => f && !/not stated/i.test(f)) : [];
              return (
                <div key={i} className="p-4 md:p-5 bg-slate-50 rounded-xl border border-slate-200">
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
                    <div className="md:col-span-2">
                      <div className="text-xs font-bold text-red-600 uppercase mb-1">💣 Fatal Flaws</div>
                      {flaws.length > 0 ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">{flaws.map((f: string, j: number) => <div key={j} className="bg-red-50 border border-red-100 p-2 rounded text-xs text-red-800">⚠️ {f}</div>)}</div>
                      ) : <p className="text-xs text-slate-400">No flaws identified.</p>}
                    </div>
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
        </div>
      )}

      {/* 8. TECHNICAL & MOBILE AUDIT */}
      {show8 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-8 shadow-sm">
          <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-6 flex items-center gap-2"><span className="text-indigo-600">{NUM['8']}.</span> Technical & Mobile Audit</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { label: 'HTTPS', status: (audit.target_url || '').startsWith('https') ? 'pass' : 'fail' },
              { label: 'Fast Load', status: (scores.performance || 0) >= 50 ? 'pass' : (scores.performance || 0) > 0 ? 'warn' : 'unknown' },
              { label: 'Mobile Friendly', status: 'unknown' },
              { label: 'No Mixed Content', status: 'unknown' },
            ].map((item, i) => (
              <div key={i} className={`p-3 rounded-lg border text-center ${item.status === 'pass' ? 'bg-emerald-50 border-emerald-200' : item.status === 'fail' ? 'bg-red-50 border-red-200' : item.status === 'warn' ? 'bg-amber-50 border-amber-200' : 'bg-slate-50 border-slate-100'}`}>
                <div className={`text-lg font-bold mb-1 ${item.status === 'pass' ? 'text-emerald-700' : item.status === 'fail' ? 'text-red-700' : item.status === 'warn' ? 'text-amber-700' : 'text-slate-400'}`}>{item.status === 'pass' ? '✓' : item.status === 'fail' ? '✗' : item.status === 'warn' ? '!' : '–'}</div>
                <div className="text-xs font-medium text-slate-700">{item.label}</div>
                {item.status === 'unknown' && <div className="text-[9px] text-slate-400 mt-0.5">Not assessed</div>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 9. PRIORITY ISSUES */}
      {show9 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-8 shadow-sm">
          <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-6 flex items-center gap-2"><span className="text-indigo-600">{NUM['9']}.</span> Priority Issues</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart><Pie data={pieData} cx="50%" cy="50%" innerRadius={40} outerRadius={70} paddingAngle={5} dataKey="value">{pieData.map((e, i) => <Cell key={i} fill={e.color} />)}</Pie><Tooltip /><Legend verticalAlign="bottom" height={36} iconSize={8} wrapperStyle={{ fontSize: '10px' }} /></PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-2">
              {findings.slice(0, 3).map((f: any, i: number) => (
                <div key={i} className="p-3 bg-red-50 border border-red-100 rounded-lg"><div className="text-xs font-bold text-red-900 mb-1">{f.risk} Risk</div><div className="text-xs text-red-800">{f.finding}</div></div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 10. 30-DAY ACTION PLAN */}
      {show10 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-8 shadow-sm">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg md:text-xl font-bold text-slate-900 flex items-center gap-2"><span className="text-indigo-600">{NUM['10']}.</span> 30-Day Action Plan</h2>
            <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-1 rounded-full uppercase">AI-Generated</span>
          </div>
          <div className="space-y-6">
            {brief.plan.map((week: any, i: number) => (
              <div key={i} className="flex gap-4">
                <div className="flex-shrink-0 w-16 md:w-20 text-xs md:text-sm font-bold text-indigo-600 pt-1">{week.week}</div>
                <div className="flex-1 border-l-2 border-indigo-100 pl-4">
                  <h3 className="font-bold text-slate-900 mb-2 text-sm md:text-base">{week.focus}</h3>
                  <ul className="space-y-1">{week.actions?.map((action: string, j: number) => <li key={j} className="text-xs md:text-sm text-slate-700 flex gap-2"><span className="text-slate-400">•</span> {action}</li>)}</ul>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 11. REACHABILITY CHECKLIST */}
      {show11 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-8 shadow-sm">
          <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-2 flex items-center gap-2"><span className="text-indigo-600">{NUM['11']}.</span> Can Customers Reach You?</h2>
          <p className="text-xs text-slate-500 mb-6">✓ Pass · ✗ Fail · – Couldn't check (tool could not verify)</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[
              { key: 'phone_visible', label: 'Phone number visible' },
              { key: 'tap_to_call', label: 'Tap-to-call link' },
              { key: 'whatsapp_button', label: 'WhatsApp button' },
              { key: 'booking_button', label: 'Booking button' },
              { key: 'address_and_map', label: 'Address & map' },
              { key: 'opening_hours', label: 'Opening hours' },
              { key: 'mobile_friendly', label: 'Mobile-friendly viewport' },
            ].map((item, i) => {
              const val = reachability[item.key];
              const status = val === 'pass' ? 'pass' : val === 'fail' ? 'fail' : 'unknown';
              return (
                <div key={i} className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg border border-slate-100">
                  <Badge status={status} />
                  <span className="text-sm font-medium text-slate-700">{item.label}</span>
                  {val === "couldn't check" && <span className="ml-auto text-[10px] text-slate-400">–</span>}
                </div>
              );
            })}
          </div>
          {reachability._note && <p className="text-xs text-slate-500 mt-4 italic">Note: {reachability._note}</p>}
        </div>
      )}

      {/* 12. REVIEW HELPER */}
      {show12 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-8 shadow-sm">
          <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-6 flex items-center gap-2"><span className="text-indigo-600">{NUM['12']}.</span> Review Helper</h2>
          <div className="mb-6">
            <h3 className="text-sm font-bold text-slate-700 mb-2">📱 WhatsApp Message to Ask for Reviews</h3>
            <div className="bg-emerald-50 border border-emerald-100 rounded-lg p-4 relative">
              <p className="text-sm text-emerald-900 whitespace-pre-wrap pr-10">{reviewHelper.whatsapp_ask}</p>
              <button onClick={() => handleCopy(reviewHelper.whatsapp_ask, 99)} className="absolute top-3 right-3 p-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded transition" title="Copy">
                {copiedIndex === 99 ? <span className="text-[10px] font-bold">✓</span> : <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>}
              </button>
            </div>
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-700 mb-2">💬 Draft Replies to Reviews</h3>
            <div className="space-y-3">
              {reviewHelper.draft_replies?.map((reply: string, i: number) => (
                <div key={i} className="bg-slate-50 border border-slate-100 rounded-lg p-4 relative">
                  <div className="text-[10px] font-bold text-slate-500 uppercase mb-1">Reply {i + 1}</div>
                  <p className="text-sm text-slate-700 whitespace-pre-wrap pr-10">{reply}</p>
                  <button onClick={() => handleCopy(reply, 100 + i)} className="absolute top-3 right-3 p-1.5 bg-slate-600 hover:bg-slate-700 text-white rounded transition" title="Copy">
                    {copiedIndex === 100 + i ? <span className="text-[10px] font-bold">✓</span> : <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 13. WEEKLY 3 ACTIONS */}
      {show13 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-8 shadow-sm">
          <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-6 flex items-center gap-2"><span className="text-indigo-600">{NUM['13']}.</span> This Week's 3 Actions</h2>
          <div className="space-y-4">
            {weeklyActions.map((action: any, i: number) => (
              <div key={i} className="bg-indigo-50 border border-indigo-100 rounded-lg p-4 relative">
                <div className="text-xs font-bold text-indigo-600 uppercase mb-2">{action.platform}</div>
                <p className="text-sm text-slate-800 whitespace-pre-wrap pr-10">{action.text}</p>
                <button onClick={() => handleCopy(action.text, 200 + i)} className="absolute top-3 right-3 p-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded transition" title="Copy">
                  {copiedIndex === 200 + i ? <span className="text-[10px] font-bold">✓</span> : <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 14. PROGRESS TRACKER */}
      {show14 && (
        <div className="bg-slate-900 text-white border border-slate-700 rounded-xl p-4 md:p-8 shadow-sm">
          <h2 className="text-lg md:text-xl font-bold mb-6 flex items-center gap-2"><span className="text-indigo-400">{NUM['14']}.</span> Progress Tracker</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
            <div>
              <label className="block text-xs font-bold text-slate-400 mb-1">Week Starting</label>
              <input type="date" value={weekStart} onChange={(e) => setWeekStart(e.target.value)} className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-white" />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-400 mb-1">Calls This Week</label>
              <input type="number" value={calls} onChange={(e) => setCalls(Number(e.target.value))} className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-white" />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-400 mb-1">Bookings This Week</label>
              <input type="number" value={bookings} onChange={(e) => setBookings(Number(e.target.value))} className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-white" />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-400 mb-1">Notes</label>
              <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-white" placeholder="Any wins or issues?" />
            </div>
          </div>
          <button onClick={handleSaveProgress} disabled={savingProgress || !weekStart} className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg transition disabled:opacity-50">
            {savingProgress ? 'Saving...' : '💾 Save This Week\'s Progress'}
          </button>

          {progress.length > 0 && (
            <div className="mt-8 border-t border-slate-700 pt-6">
              <h3 className="text-sm font-bold text-slate-400 mb-3 uppercase">History</h3>
              <div className="space-y-2">
                {progress.map((log: any) => (
                  <div key={log.id} className="flex justify-between items-center p-3 bg-slate-800 rounded-lg">
                    <div>
                      <div className="text-sm font-bold text-slate-200">{log.week_start}</div>
                      {log.notes && <div className="text-xs text-slate-400 mt-0.5">{log.notes}</div>}
                    </div>
                    <div className="text-right">
                      <div className="text-emerald-400 font-bold">{log.calls} Calls · {log.bookings} Bookings</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}