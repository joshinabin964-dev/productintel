'use client';
import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';

export default function ConsultantBrief() {
  const [brief, setBrief] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  useEffect(() => { loadBrief(); }, []);

  const loadBrief = async () => {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const res = await fetch('/api/brief', { headers: { 'x-user-id': user.id } });
    const data = await res.json();
    if (res.ok && data) setBrief(data);
    setLoading(false);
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

  if (!brief) {
    return (
      <div className="p-6 md:p-8 max-w-4xl mx-auto text-center">
        <div className="bg-white border border-slate-200 rounded-2xl p-12 shadow-sm">
          <div className="text-6xl mb-4">📋</div>
          <h1 className="text-2xl font-bold text-slate-900 mb-2">Consultant Brief</h1>
          <p className="text-slate-600 max-w-lg mx-auto mb-8">
            Get a complete, evidence-based growth strategy. We analyze your data and write the story, the plan, and the proof.
          </p>
          <button onClick={handleGenerate} disabled={generating} className="px-8 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition disabled:opacity-50 shadow-lg flex items-center gap-2 mx-auto">
            {generating ? 'Writing Brief...' : '📝 Generate My Brief'}
          </button>
        </div>
      </div>
    );
  }

  // 🔥 FIX: convert literal "\n" (backslash-n) into real newlines, then split into paragraphs
  const storyParagraphs = (brief.story || '')
    .replace(/\\n/g, '\n')
    .split(/\n+/)
    .map((p: string) => p.trim())
    .filter(Boolean);

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">📋 Consultant Brief</h1>
          <p className="text-slate-600 mt-1">Your evidence-based growth strategy.</p>
        </div>
        <div className="flex gap-3">
          <button 
            onClick={() => window.open('/dashboard/brief/print', '_blank')} 
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold rounded-lg transition shadow-sm flex items-center gap-2"
          >
            📄 Download PDF
          </button>
          <button onClick={handleGenerate} disabled={generating} className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold rounded-lg transition disabled:opacity-50">
            {generating ? 'Regenerating...' : '🔄 Refresh'}
          </button>
        </div>
      </div>

      {/* THE STORY */}
      <div className="bg-white border border-slate-200 rounded-xl p-8 shadow-sm mb-6">
        <h2 className="text-xl font-bold text-slate-900 mb-4 flex items-center gap-2">
          <span className="text-indigo-600">1.</span> The Story
        </h2>
        <div className="space-y-4">
          {storyParagraphs.map((p: string, i: number) => (
            <p key={i} className="text-slate-700 leading-relaxed">{p}</p>
          ))}
        </div>
      </div>

      {/* THE PLAN */}
      <div className="bg-white border border-slate-200 rounded-xl p-8 shadow-sm mb-6">
        <h2 className="text-xl font-bold text-slate-900 mb-6 flex items-center gap-2">
          <span className="text-indigo-600">2.</span> The 4-Week Plan
        </h2>
        <div className="space-y-6">
          {brief.plan?.map((week: any, i: number) => (
            <div key={i} className="flex gap-4">
              <div className="flex-shrink-0 w-20 text-sm font-bold text-indigo-600 pt-1">{week.week}</div>
              <div className="flex-1">
                <h3 className="font-bold text-slate-900 mb-2">{week.focus}</h3>
                <ul className="space-y-1">
                  {week.actions?.map((action: string, j: number) => (
                    <li key={j} className="text-sm text-slate-700 flex gap-2">
                      <span className="text-slate-400">•</span> {action}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* THE PROOF */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-8 shadow-sm">
        <h2 className="text-xl font-bold text-slate-900 mb-4 flex items-center gap-2">
          <span className="text-indigo-600">3.</span> The Proof
        </h2>
        <ul className="space-y-2">
          {brief.proof?.map((point: string, i: number) => (
            <li key={i} className="text-sm text-slate-700 flex gap-2">
              <span className="text-indigo-500 font-bold">✓</span> {point}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}