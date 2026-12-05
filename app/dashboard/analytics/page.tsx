'use client';

import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';
import EmptyState from '../../../components/EmptyState';

const PERSONA_COLORS: Record<string, string> = {
  impatient: 'bg-red-100 text-red-800 border-red-200',
  skimming: 'bg-orange-100 text-orange-800 border-orange-200',
  explorer: 'bg-blue-100 text-blue-800 border-blue-200',
  nonNative: 'bg-purple-100 text-purple-800 border-purple-200',
  keyboard: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  beginner: 'bg-yellow-100 text-yellow-800 border-yellow-200',
};

// 🔥 Strip markdown bold markers and clean whitespace
const clean = (s: string) => s.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();

export default function Analytics() {
  const [loading, setLoading] = useState(true);
  const [audit, setAudit] = useState<any>(null);
  const [synth, setSynth] = useState<any>(null);
  const [aiBriefing, setAiBriefing] = useState<string>('');
  const [briefingError, setBriefingError] = useState<string>('');

  useEffect(() => {
    const fetchData = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      try {
        const res = await fetch('/api/analytics/briefing', { headers: { 'x-user-id': user.id } });
        const data = await res.json();
        if (res.ok) {
          setAudit(data.audit);
          setSynth(data.synth);
          setAiBriefing(data.aiBriefing || '');
          setBriefingError(data.briefingError || '');
        }
      } catch (err) {
        console.error('Failed to fetch briefing', err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  if (loading) {
    return <div className="p-6 md:p-8 max-w-7xl mx-auto"><div className="text-slate-500 font-medium">Loading AI Briefing...</div></div>;
  }

  if (!audit && !synth) {
    return (
      <div className="p-6 md:p-8 max-w-7xl mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">AI Briefing</h1>
          <p className="text-slate-600 mt-1">Your personalized product readiness report.</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl">
          <EmptyState
            iconPath="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"
            title="No data yet"
            message="Run an AI Audit or Traffic Simulation to get your personalized briefing."
            requirement="Requires audit or simulation data"
            actionLabel="Run AI Audit"
            actionHref="/dashboard/ai-analyst"
          />
        </div>
      </div>
    );
  }

  // 🔥 ROBUST PARSER — handles **bold** markers and inline numbered items
  const parseBriefing = (text: string) => {
    const cleanText = text.replace(/\*\*/g, ''); // strip bold markers
    
    const verdictMatch = cleanText.match(/Launch Readiness Verdict[:\s]*([\s\S]*?)(?=Top\s+3\s+Action\s+Items|Top\s+Action\s+Items|$)/i);
    const verdict = verdictMatch?.[1]?.trim() || '';
    
    const actionsMatch = cleanText.match(/Top\s+(?:3\s+)?Action\s+Items[:\s]*([\s\S]*)/i);
    const actionsText = actionsMatch?.[1]?.trim() || '';
    
    // Split on numbered items (handles "1.", "2.", etc. even inline)
    const actionBlocks = actionsText
      .split(/(?=\d+\.\s+(?:Problem|PROBLEM))/)
      .map(b => b.trim())
      .filter(b => b.length > 10);
    
    return { verdict, actionBlocks };
  };

  const { verdict, actionBlocks } = parseBriefing(aiBriefing);
  const parseFailed = aiBriefing.length > 0 && !verdict && actionBlocks.length === 0;

  // 🔥 Only show audit block if we have at least one real score
  const hasAuditData = audit && (
    audit.overallScore != null || 
    audit.seoScore != null || 
    audit.perfScore != null || 
    audit.criticalIssues?.length > 0
  );

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">AI Briefing</h1>
        <p className="text-slate-600 mt-1">Your personalized product readiness report with actionable solutions.</p>
      </div>

      {briefingError && (
        <div className="mb-6 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm font-medium">
          ⚠️ AI briefing unavailable: {briefingError}
        </div>
      )}

      {/* 🔥 AI EXECUTIVE VERDICT */}
      {aiBriefing && (
        <div className="bg-gradient-to-br from-indigo-600 to-purple-700 rounded-xl p-6 text-white shadow-lg mb-8">
          <h2 className="text-lg font-bold mb-3 flex items-center gap-2">
            <span className="text-2xl">🧠</span> AI Executive Verdict
          </h2>
          {parseFailed ? (
            <pre className="whitespace-pre-wrap text-sm text-indigo-100 font-sans leading-relaxed">{aiBriefing}</pre>
          ) : (
            <>
              {verdict && <p className="text-indigo-100 leading-relaxed mb-4">{verdict}</p>}
              {actionBlocks.length > 0 && (
                <div className="space-y-4 mt-6">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-indigo-200">Top Action Items</h3>
                  {actionBlocks.map((block, idx) => {
                    const problemMatch = block.match(/Problem:\s*(.+?)(?=\s*Solution:|$)/is);
                    const solutionMatch = block.match(/Solution:\s*(.+?)(?=\s*Impact:|$)/is);
                    const impactMatch = block.match(/Impact:\s*(.+)/is);
                    return (
                      <div key={idx} className="bg-white/10 backdrop-blur rounded-lg p-4 border border-white/20">
                        <div className="flex items-start gap-3">
                          <div className="flex-shrink-0 w-8 h-8 rounded-full bg-white/20 flex items-center justify-center font-bold text-sm">{idx + 1}</div>
                          <div className="flex-1 space-y-2">
                            {problemMatch && (
                              <div>
                                <div className="text-xs font-bold uppercase text-red-200 mb-1">Problem</div>
                                <div className="text-sm text-white">{clean(problemMatch[1])}</div>
                              </div>
                            )}
                            {solutionMatch && (
                              <div>
                                <div className="text-xs font-bold uppercase text-emerald-200 mb-1">Solution</div>
                                <div className="text-sm text-white">{clean(solutionMatch[1])}</div>
                              </div>
                            )}
                            {impactMatch && (
                              <div>
                                <div className="text-xs font-bold uppercase text-blue-200 mb-1">Impact</div>
                                <div className="text-sm text-indigo-100">{clean(impactMatch[1])}</div>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* 🔥 REAL AUDIT DATA — only if we have real scores */}
      {hasAuditData && (
        <div className="mb-8">
          <div className="flex items-center gap-2 mb-4">
            <h2 className="text-lg font-bold text-slate-900">Real Audit Data</h2>
            <span className="px-2 py-0.5 bg-emerald-100 text-emerald-700 text-xs font-bold rounded">LIVE</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xs text-slate-500 uppercase font-bold mb-2">Overall Score</div>
              <div className="text-4xl font-bold text-indigo-600">{audit.overallScore ?? '—'}<span className="text-lg text-slate-400">/100</span></div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xs text-slate-500 uppercase font-bold mb-2">SEO Health</div>
              <div className={`text-4xl font-bold ${audit.seoScore == null ? 'text-slate-400' : audit.seoScore >= 80 ? 'text-emerald-600' : audit.seoScore >= 60 ? 'text-amber-600' : 'text-red-600'}`}>
                {audit.seoScore ?? '—'}<span className="text-lg text-slate-400">/100</span>
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xs text-slate-500 uppercase font-bold mb-2">Performance</div>
              <div className={`text-4xl font-bold ${audit.perfScore == null ? 'text-slate-400' : audit.perfScore >= 80 ? 'text-emerald-600' : audit.perfScore >= 60 ? 'text-amber-600' : 'text-red-600'}`}>
                {audit.perfScore ?? '—'}<span className="text-lg text-slate-400">/100</span>
              </div>
            </div>
          </div>

          {audit.criticalIssues?.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-4">Verified Issues & Fixes</h3>
              <div className="space-y-4">
                {audit.criticalIssues.map((issue: any, idx: number) => (
                  <div key={idx} className="border-l-4 border-red-500 pl-4 py-2">
                    <div className="flex items-start justify-between mb-2">
                      <h4 className="font-semibold text-slate-900">{issue.title}</h4>
                      <span className={`text-xs font-bold px-2 py-1 rounded ${issue.severity === 'Critical' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`}>
                        {issue.severity}
                      </span>
                    </div>
                    {issue.evidence && (
                      <div className="text-xs text-slate-600 mb-2 bg-slate-50 p-2 rounded border-l-2 border-indigo-500">
                        <strong>Evidence:</strong> {issue.evidence}
                      </div>
                    )}
                    <div className="text-sm text-emerald-700 bg-emerald-50 p-3 rounded-lg border border-emerald-200">
                      <strong>💡 Fix:</strong> {issue.fix}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 🔥 SYNTHETIC — labeled, honest */}
      {synth && (
        <div>
          <div className="flex items-center gap-2 mb-4">
            <h2 className="text-lg font-bold text-slate-900">Synth Panel Results</h2>
            <span className="px-2 py-0.5 bg-purple-100 text-purple-700 text-xs font-bold rounded">SIMULATED</span>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="text-sm text-slate-600 mb-4">
              {synth.totalEvents} simulated user interactions across {synth.personaBreakdown.length} persona types.
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {synth.personaBreakdown.map((p: any) => (
                <div key={p.name} className="border border-slate-200 rounded-lg p-4">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="font-bold text-slate-900 capitalize">{p.name}</h4>
                    <span className={`text-xs font-bold px-2 py-1 rounded border ${PERSONA_COLORS[p.name] || 'bg-slate-100 text-slate-700 border-slate-200'}`}>Persona</span>
                  </div>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between"><span className="text-slate-600">Pageviews</span><span className="font-semibold">{p.pageviews}</span></div>
                    <div className="flex justify-between"><span className="text-slate-600">Conversions</span><span className="font-semibold">{p.conversions}</span></div>
                    <div className="flex justify-between pt-2 border-t border-slate-100"><span className="text-slate-600">Conv. Rate</span><span className="font-bold text-emerald-600">{p.conversionRate}</span></div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}