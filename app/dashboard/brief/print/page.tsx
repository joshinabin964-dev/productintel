'use client';
import { useState, useEffect } from 'react';
import { supabase } from '../../../../lib/supabaseClient';

export default function BriefPrint() {
  const [brief, setBrief] = useState<any>(null);
  const [fixes, setFixes] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [agencyName, setAgencyName] = useState('');
  const [agencyLogo, setAgencyLogo] = useState<string | null>(null);

  useEffect(() => {
    const loadData = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data: settings } = await supabase.from('agency_settings').select('*').eq('user_id', user.id).single();
      if (settings?.agency_name) setAgencyName(settings.agency_name);
      if (settings?.agency_logo) setAgencyLogo(settings.agency_logo);

      const briefRes = await fetch('/api/brief', { headers: { 'x-user-id': user.id } });
      const briefData = await briefRes.json();
      if (briefRes.ok) setBrief(briefData);

      const fixesRes = await fetch('/api/growth-engine', { headers: { 'x-user-id': user.id } });
      const fixesData = await fixesRes.json();
      if (fixesRes.ok) setFixes(fixesData);

      setLoading(false);
    };
    loadData();
  }, []);

  if (loading) return <div className="p-10 text-center">Loading report...</div>;

  const today = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const brandLabel = agencyName || 'ProductIntel AI Consultancy';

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
        }
      `}</style>

      <div className="bg-gray-100 min-h-screen py-10 print:bg-white print:p-0 print:m-0">
        <div className="max-w-[210mm] mx-auto mb-6 flex justify-between items-center print:hidden">
          <button onClick={() => window.history.back()} className="text-slate-600 hover:text-slate-900">← Back to Brief</button>
          <button onClick={() => window.print()} className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg shadow-lg">
            🖨️ Save as PDF
          </button>
        </div>

        <div className="max-w-[210mm] mx-auto bg-white shadow-2xl print:shadow-none print:max-w-none">
          
          {/* PAGE 1: COVER */}
          <div className="h-[297mm] p-12 flex flex-col justify-between border-b-4 border-indigo-600 print:border-b-4 print:border-indigo-600">
            <div>
              {agencyLogo && <img src={agencyLogo} alt="Agency Logo" className="h-16 mb-8 object-contain" />}
              <div className="text-xs font-bold text-indigo-600 tracking-[0.2em] uppercase mb-4">Confidential Strategy Report</div>
              <h1 className="text-5xl font-extrabold text-slate-900 leading-tight mb-6">
                Strategic Growth &<br />Conversion Audit
              </h1>
              <p className="text-xl text-slate-600">Prepared for your product's next phase of scaling.</p>
            </div>
            <div className="space-y-4">
              <div className="flex justify-between border-t border-slate-200 pt-4">
                <span className="text-sm font-bold text-slate-500 uppercase">Date</span>
                <span className="text-sm font-medium text-slate-900">{today}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-4">
                <span className="text-sm font-bold text-slate-500 uppercase">Prepared By</span>
                <span className="text-sm font-medium text-slate-900">{brandLabel}</span>
              </div>
            </div>
          </div>

          {/* PAGE 2: EXECUTIVE SUMMARY */}
          <div className="p-12 min-h-[297mm] print:min-h-[297mm]">
            <h2 className="text-3xl font-bold text-slate-900 mb-8 border-b-2 border-indigo-100 pb-4">1. Executive Summary</h2>
            <div className="space-y-6 text-lg text-slate-700 leading-relaxed">
              {brief?.story?.replace(/\\n/g, '\n').split('\n').map((p: string, i: number) => (
                p.trim() && <p key={i}>{p}</p>
              ))}
            </div>
            
            <div className="mt-16 bg-slate-50 p-8 rounded-xl border border-slate-200">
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

          {/* PAGE 3: NEXT 3 FIXES */}
          <div className="p-12 min-h-[297mm] print:min-h-[297mm]">
            <h2 className="text-3xl font-bold text-slate-900 mb-8 border-b-2 border-indigo-100 pb-4">2. The Next 3 High-Impact Fixes</h2>
            <div className="space-y-8">
              {fixes?.fixes?.map((fix: any, i: number) => (
                <div key={i} className="border border-slate-200 rounded-xl p-6 break-inside-avoid">
                  <div className="flex justify-between items-start mb-4">
                    <h3 className="text-xl font-bold text-slate-900">Fix #{i + 1}: {fix.theme}</h3>
                    <div className="flex gap-1">
                      {fix.sources?.map((s: string) => (
                        <span key={s} className="text-[10px] font-bold bg-indigo-100 text-indigo-700 px-2 py-1 rounded uppercase">{s}</span>
                      ))}
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-4 mb-4">
                    <div className="bg-red-50 p-4 rounded border border-red-100 print:bg-red-50 print:border-red-100">
                      <div className="text-xs font-bold text-red-700 uppercase mb-1">❌ Current State</div>
                      <p className="text-sm text-red-900">{fix.before}</p>
                    </div>
                    <div className="bg-emerald-50 p-4 rounded border border-emerald-100 print:bg-emerald-50 print:border-emerald-100">
                      <div className="text-xs font-bold text-emerald-700 uppercase mb-1">✅ The Fix</div>
                      <p className="text-sm font-bold text-emerald-900">{fix.after}</p>
                    </div>
                  </div>
                  
                  {/* 🔥 NEW: Bracket Disclaimer for PDF */}
                  {fix.after.includes('[') && (
                    <p className="text-[10px] text-amber-600 mt-2 font-medium print:text-amber-700">
                      ⚠️ Replace any [BRACKETED] text with your real data before publishing.
                    </p>
                  )}

                  <p className="text-sm text-slate-600"><strong>Strategy:</strong> {fix.action}</p>
                </div>
              ))}
            </div>
          </div>

          {/* PAGE 4: 4-WEEK PLAN */}
          <div className="p-12 min-h-[297mm] print:min-h-[297mm]">
            <h2 className="text-3xl font-bold text-slate-900 mb-8 border-b-2 border-indigo-100 pb-4">3. The 4-Week Execution Plan</h2>
            <div className="space-y-8">
              {brief?.plan?.map((week: any, i: number) => (
                <div key={i} className="flex gap-6 break-inside-avoid">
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
              <p className="text-xs text-slate-400">Prepared by {brandLabel}. Confidential.</p>
            </div>
          </div>

        </div>
      </div>
    </>
  );
}