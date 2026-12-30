'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { supabase } from '../../../lib/supabaseClient';

export default function FullReportGuide() {
  const [url, setUrl] = useState('');
  const [runningAudit, setRunningAudit] = useState(false);
  const [auditDone, setAuditDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchOnboarding = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase.from('onboarding').select('product_url').eq('user_id', user.id).single();
      if (data?.product_url) setUrl(data.product_url);
    };
    fetchOnboarding();
  }, []);

  const handleRunFullAudit = async () => {
    if (!url.trim()) { setError('Connect a website first.'); return; }
    setRunningAudit(true); setError(null);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setRunningAudit(false); return; }
    const res = await fetch('/api/website-audit', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-user-id': user.id },
      body: JSON.stringify({ url: url.trim() })
    });
    if (res.ok) {
      setAuditDone(true);
      window.open('/dashboard/brief/print', '_blank');
    } else {
      const d = await res.json();
      setError(d.error || 'Audit failed.');
    }
    setRunningAudit(false);
  };

  return (
    <div className="p-6 md:p-8 max-w-3xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">📑 Full Report Pipeline</h1>
        <p className="text-slate-600 mt-1">
          The <strong>Next 3 Fixes</strong> page gives a quick scan. This page walks you through the steps that feed the complete <strong>21-point branded report</strong>.
        </p>
        {url && <p className="text-xs text-slate-400 mt-2 font-mono">Target: {url}</p>}
      </div>

      <div className="space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex items-start gap-4">
          <div className="w-8 h-8 shrink-0 rounded-full bg-slate-100 text-slate-600 font-bold flex items-center justify-center">1</div>
          <div className="flex-1">
            <h3 className="font-bold text-slate-900">Run Competitor Spy</h3>
            <p className="text-sm text-slate-600 mt-1">Pull competitor positioning, pricing and weaknesses so the report shows where this site stands in its market.</p>
            <Link href="/dashboard/market" className="inline-flex items-center gap-1 mt-3 text-sm font-bold text-indigo-600 hover:text-indigo-700">
              Open Competitor Spy
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" /></svg>
            </Link>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex items-start gap-4">
          <div className="w-8 h-8 shrink-0 rounded-full bg-slate-100 text-slate-600 font-bold flex items-center justify-center">2</div>
          <div className="flex-1">
            <h3 className="font-bold text-slate-900">Run Review Analyzer</h3>
            <p className="text-sm text-slate-600 mt-1">Collect real user complaints and praise from the web so the report is grounded in evidence, not guesses.</p>
            <Link href="/dashboard/feedback" className="inline-flex items-center gap-1 mt-3 text-sm font-bold text-indigo-600 hover:text-indigo-700">
              Open Review Analyzer
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" /></svg>
            </Link>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-700 rounded-xl p-5 shadow-sm flex items-start gap-4 text-white">
          <div className={`w-8 h-8 shrink-0 rounded-full font-bold flex items-center justify-center ${auditDone ? 'bg-emerald-500 text-slate-900' : 'bg-indigo-600 text-white'}`}>
            {auditDone ? '✓' : '3'}
          </div>
          <div className="flex-1">
            <h3 className="font-bold">Run Full Audit</h3>
            <p className="text-sm text-slate-300 mt-1">
              Combines Core Web Vitals, SEO structure, competitor + review evidence and UI/UX into one branded PDF you can send to a client.
            </p>
            {error && <p className="text-sm text-red-400 mt-2">{error}</p>}
            <button
              onClick={handleRunFullAudit}
              disabled={runningAudit}
              className="mt-3 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold rounded-lg transition disabled:opacity-50 inline-flex items-center gap-2"
            >
              {runningAudit ? 'Running Audit...' : '🚀 Run Full Audit'}
            </button>
            {auditDone && (
              <Link href="/dashboard/brief" className="ml-3 text-sm text-slate-300 hover:text-white underline underline-offset-2">Open Consultant Brief</Link>
            )}
          </div>
        </div>
      </div>

      <div className="mt-6 text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-4">
        💡 Order matters: Spy + Reviews first give the audit real context. If you skip them, the report still generates but with less competitive evidence.
      </div>
    </div>
  );
}