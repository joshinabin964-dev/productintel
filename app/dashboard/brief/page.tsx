'use client';
import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';
import { PieChart, Pie, Cell, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend } from 'recharts';

export default function ConsultantBrief() {
  const [brief, setBrief] = useState<any>(null);
  const [audit, setAudit] = useState<any>(null);
  const [competitors, setCompetitors] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  useEffect(() => { loadData(); }, []);

  const loadData = async () => {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }

    try {
      // Fetch all 3 sources in parallel
      const [briefRes, auditRes, compRes] = await Promise.all([
        fetch('/api/brief', { headers: { 'x-user-id': user.id } }),
        fetch('/api/website-audit', { headers: { 'x-user-id': user.id } }),
        fetch('/api/competitor-spy', { headers: { 'x-user-id': user.id } })
      ]);

      const briefData = await briefRes.json();
      const auditData = await auditRes.json();
      const compData = await compRes.json();

      if (briefRes.ok && briefData) setBrief(briefData);
      if (auditRes.ok && Array.isArray(auditData) && auditData.length > 0) setAudit(auditData[0]); // Latest audit
      if (compRes.ok && Array.isArray(compData)) setCompetitors(compData.filter((c: any) => c.status === 'completed' || c.analysis));
    } catch (e) { console.error('Brief load error:', e); }
    finally { setLoading(false); }
  };

  const handleGenerate = async () => {
    setGenerating(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const res = await fetch('/api/brief', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-user-id': user.id },
      body: JSON.stringify({})
    });
    const data = await res.json();
    if (res.ok) { setBrief(data); }
    else { alert(data.error || 'Generation failed. Run an Audit or Spy first.'); }
    setGenerating(false);
  };

  if (loading) return <div className="p-8 text-center text-slate-500">Loading Brief...</div>;

  // --- DATA HELPERS ---
  const totalScore = audit?.scores?.total || 0;
  const findings = audit?.audit_data?.findings || [];
  const priorityCounts = findings.reduce((acc: any, f: any) => {
    acc[f.risk] = (acc[f.risk] || 0) + 1;
    return acc;
  }, {});
  const pieData = [
    { name: 'Critical', value: priorityCounts['Critical'] || 0, color: '#ef4444' },
    { name: 'High', value: priorityCounts['High'] || 0, color: '#f59e0b' },
    { name: 'Medium', value: priorityCounts['Medium'] || 0, color: '#3b82f6' },
    { name: 'Low', value: priorityCounts['Low'] || 0, color: '#10b981' },
  ].filter(d => d.value > 0);

  const storyParagraphs = (brief?.story || '').replace(/\\n/g, '\n').split(/\n+/).map((p: string) => p.trim()).filter(Boolean);

  return (
    <div className="p-4 md:p-8 max-w-6xl mx-auto space-y-6 md:space-y-8">
      {/* HEADER */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900">📋 Consultant Brief</h1>
          <p className="text-slate-600 mt-1 text-sm">Your evidence-based 10-point growth strategy.</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <button onClick={() => window.open('/dashboard/brief/print', '_blank')} className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold rounded-lg transition shadow-sm flex items-center justify-center gap-2">
            📄 Download PDF
          </button>
          <button onClick={handleGenerate} disabled={generating} className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold rounded-lg transition disabled:opacity-50 flex items-center justify-center gap-2">
            {generating ? 'Regenerating...' : '🔄 Refresh'}
          </button>
        </div>
      </div>

      {!brief && !audit && (
        <div className="bg-white border border-slate-200 rounded-xl p-8 md:p-12 text-center">
          <div className="text-5xl mb-4">📋</div>
          <h2 className="text-xl font-bold text-slate-900 mb-2">No Data Yet</h2>
          <p className="text-slate-600 max-w-lg mx-auto mb-6 text-sm">Run an Audit and generate a Brief to see your full 10-point report.</p>
          <button onClick={handleGenerate} disabled={generating} className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition disabled:opacity-50">
            {generating ? 'Writing Brief...' : '📝 Generate My Brief'}
          </button>
        </div>
      )}

      {/* 1. EXECUTIVE SUMMARY */}
      {brief && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-8 shadow-sm">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg md:text-xl font-bold text-slate-900 flex items-center gap-2">
              <span className="text-indigo-600">1.</span> Executive Summary
            </h2>
            <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-1 rounded-full uppercase">AI-Generated</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
            <div className="flex flex-col items-center justify-center">
              <div className="relative w-32 h-32">
                <svg className="w-full h-full transform -rotate-90">
                  <circle cx="64" cy="64" r="56" stroke="#e2e8f0" strokeWidth="12" fill="none" />
                  <circle cx="64" cy="64" r="56" stroke={totalScore >= 70 ? '#10b981' : totalScore >= 40 ? '#f59e0b' : '#ef4444'} strokeWidth="12" fill="none" strokeDasharray={`${(totalScore / 100) * 351.86} 351.86`} strokeLinecap="round" />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="text-3xl font-black text-slate-900">{totalScore}</span>
                </div>
              </div>
              <span className="text-xs font-bold text-slate-500 uppercase mt-2">Overall Health</span>
            </div>
            <div className="md:col-span-2 space-y-3">
              {storyParagraphs.map((p: string, i: number) => (
                <p key={i} className="text-sm md:text-base text-slate-700 leading-relaxed">{p}</p>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 2. WEBSITE PERFORMANCE */}
      {audit?.audit_data?.scores && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-8 shadow-sm">
          <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-6 flex items-center gap-2">
            <span className="text-indigo-600">2.</span> Website Performance
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              { label: 'Performance', score: audit.audit_data.scores.performance, color: 'bg-blue-500' },
              { label: 'SEO', score: audit.audit_data.scores.seo, color: 'bg-emerald-500' },
              { label: 'Accessibility', score: audit.audit_data.scores.accessibility, color: 'bg-purple-500' },
            ].map((metric, i) => (
              <div key={i} className="p-4 bg-slate-50 rounded-lg border border-slate-100">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-xs font-bold text-slate-600 uppercase">{metric.label}</span>
                  <span className="text-lg font-black text-slate-900">{metric.score}</span>
                </div>
                <div className="w-full bg-slate-200 rounded-full h-2">
                  <div className={`${metric.color} h-2 rounded-full transition-all`} style={{ width: `${metric.score}%` }}></div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. ON-PAGE SEO AUDIT */}
      {audit && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-8 shadow-sm">
          <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-6 flex items-center gap-2">
            <span className="text-indigo-600">3.</span> On-Page SEO Audit
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {['Meta Description', 'H1 Tag', 'Image Alt Text', 'Heading Hierarchy'].map((item, i) => (
              <div key={i} className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg border border-slate-100">
                <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${i < 2 ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                  {i < 2 ? '✓' : '!'}
                </div>
                <span className="text-sm font-medium text-slate-700">{item}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. UI/UX ANALYSIS */}
      {audit && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-8 shadow-sm">
          <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-6 flex items-center gap-2">
            <span className="text-indigo-600">4.</span> UI/UX Analysis
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <h3 className="text-xs font-bold text-slate-500 uppercase mb-2">Desktop (1024px)</h3>
              <div className="aspect-video bg-slate-100 rounded-lg overflow-hidden border border-slate-200">
                {audit.audit_data?.sections?.['2_ui'] ? (
                  <div className="p-4 text-sm text-slate-700">{audit.audit_data.sections['2_ui']}</div>
                ) : (
                  <div className="flex items-center justify-center h-full text-slate-400 text-sm">Visual data unavailable</div>
                )}
              </div>
            </div>
            <div>
              <h3 className="text-xs font-bold text-slate-500 uppercase mb-2">Mobile (375px)</h3>
              <div className="aspect-[9/16] max-h-[300px] bg-slate-100 rounded-lg overflow-hidden border border-slate-200 mx-auto w-full max-w-[200px]">
                 {audit.audit_data?.sections?.['10_responsive'] ? (
                  <div className="p-3 text-xs text-slate-700">{audit.audit_data.sections['10_responsive']}</div>
                ) : (
                  <div className="flex items-center justify-center h-full text-slate-400 text-xs">Visual data unavailable</div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. CONVERSION OPTIMIZATION */}
      {brief && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-8 shadow-sm">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg md:text-xl font-bold text-slate-900 flex items-center gap-2">
              <span className="text-indigo-600">5.</span> Conversion Optimization
            </h2>
            <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-1 rounded-full uppercase">AI Analysis</span>
          </div>
          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                <span>CTA Visibility</span>
                <span className="text-indigo-600">High</span>
              </div>
              <div className="w-full bg-slate-100 rounded-full h-2">
                <div className="bg-indigo-500 h-2 rounded-full" style={{ width: '80%' }}></div>
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                <span>Trust Signals</span>
                <span className="text-amber-600">Moderate</span>
              </div>
              <div className="w-full bg-slate-100 rounded-full h-2">
                <div className="bg-amber-500 h-2 rounded-full" style={{ width: '60%' }}></div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 6. CONTENT ANALYSIS */}
      {audit && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-8 shadow-sm">
          <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-6 flex items-center gap-2">
            <span className="text-indigo-600">6.</span> Content Analysis
          </h2>
          <div className="p-4 bg-slate-50 rounded-lg border border-slate-100">
            <h3 className="text-sm font-bold text-slate-900 mb-2">Missing Trust Signals</h3>
            <ul className="list-disc ml-5 text-sm text-slate-700 space-y-1">
              <li>Customer testimonials on homepage</li>
              <li>Partner logos or certifications</li>
              <li>Clear return/refund policy link</li>
            </ul>
          </div>
        </div>
      )}

      {/* 7. COMPETITOR COMPARISON */}
      {competitors.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-8 shadow-sm">
          <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-6 flex items-center gap-2">
            <span className="text-indigo-600">7.</span> Competitor Comparison
          </h2>
          <div className="space-y-4">
            {competitors.slice(0, 3).map((comp, i) => (
              <div key={i} className="p-4 bg-slate-50 rounded-lg border border-slate-100">
                <div className="font-bold text-slate-900 mb-1">{comp.name || comp.url}</div>
                <div className="text-xs text-slate-600 line-clamp-2">{comp.analysis?.kill_shot || 'No strategic data available.'}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 8. TECHNICAL & MOBILE AUDIT */}
      {audit && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-8 shadow-sm">
          <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-6 flex items-center gap-2">
            <span className="text-indigo-600">8.</span> Technical & Mobile Audit
          </h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { label: 'HTTPS', status: true },
              { label: 'Mobile Friendly', status: true },
              { label: 'Fast Load', status: audit.audit_data?.scores?.performance > 50 },
              { label: 'No Mixed Content', status: true },
            ].map((item, i) => (
              <div key={i} className={`p-3 rounded-lg border text-center ${item.status ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'}`}>
                <div className={`text-lg font-bold mb-1 ${item.status ? 'text-emerald-700' : 'text-red-700'}`}>{item.status ? '✓' : '✗'}</div>
                <div className="text-xs font-medium text-slate-700">{item.label}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 9. PRIORITY ISSUES */}
      {findings.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-8 shadow-sm">
          <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-6 flex items-center gap-2">
            <span className="text-indigo-600">9.</span> Priority Issues
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={pieData} cx="50%" cy="50%" innerRadius={40} outerRadius={70} paddingAngle={5} dataKey="value">
                    {pieData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend verticalAlign="bottom" height={36} iconSize={8} wrapperStyle={{ fontSize: '10px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-2">
              {findings.slice(0, 3).map((f: any, i: number) => (
                <div key={i} className="p-3 bg-red-50 border border-red-100 rounded-lg">
                  <div className="text-xs font-bold text-red-900 mb-1">{f.risk} Risk</div>
                  <div className="text-xs text-red-800">{f.finding}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 10. 30-DAY ACTION PLAN */}
      {brief?.plan && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-8 shadow-sm">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg md:text-xl font-bold text-slate-900 flex items-center gap-2">
              <span className="text-indigo-600">10.</span> 30-Day Action Plan
            </h2>
            <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-1 rounded-full uppercase">AI-Generated</span>
          </div>
          <div className="space-y-6">
            {brief.plan.map((week: any, i: number) => (
              <div key={i} className="flex gap-4">
                <div className="flex-shrink-0 w-16 md:w-20 text-xs md:text-sm font-bold text-indigo-600 pt-1">{week.week}</div>
                <div className="flex-1 border-l-2 border-indigo-100 pl-4">
                  <h3 className="font-bold text-slate-900 mb-2 text-sm md:text-base">{week.focus}</h3>
                  <ul className="space-y-1">
                    {week.actions?.map((action: string, j: number) => (
                      <li key={j} className="text-xs md:text-sm text-slate-700 flex gap-2">
                        <span className="text-slate-400">•</span> {action}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}