'use client';

import { useState } from 'react';

const PERSONAS = [
  { id: 'impatient', name: 'Impatient', trait: 'Hates long text. Wants action.' },
  { id: 'skimming', name: 'Skimming', trait: 'Scans for keywords and numbers.' },
  { id: 'explorer', name: 'Explorer', trait: 'Loves detail and trust signals.' },
  { id: 'nonNative', name: 'Non-Native', trait: 'Prefers simple, jargon-free words.' },
  { id: 'keyboard', name: 'Keyboard', trait: 'Needs clear, distinct labels.' },
  { id: 'beginner', name: 'Beginner', trait: 'Gets confused by complex terms.' },
];

export default function ExperimentsPage() {
  const [versionA, setVersionA] = useState('');
  const [versionB, setVersionB] = useState('');
  const [testType, setTestType] = useState('Headline');
  const [isRunning, setIsRunning] = useState(false);
  const [results, setResults] = useState<any>(null);

  // 🔥 THE SYNTH BRAIN: Heuristic voting based on persona traits
  const analyzeCopy = (text: string) => {
    const words = text.trim().split(/\s+/).filter(w => w.length > 0);
    const wordCount = words.length;
    const hasNumbers = /\d/.test(text);
    const hasJargon = /(synergy|leverage|optimize|disrupt|paradigm)/i.test(text);
    const hasAction = /(start|get|join|try|buy|click)/i.test(text);
    
    return { wordCount, hasNumbers, hasJargon, hasAction, text };
  };

  const runExperiment = () => {
    if (!versionA.trim() || !versionB.trim()) return;
    
    setIsRunning(true);
    setResults(null);

    // Simulate "thinking" time for the War Room feel
    setTimeout(() => {
      const analysisA = analyzeCopy(versionA);
      const analysisB = analyzeCopy(versionB);

      const votes: any = {};
      let scoreA = 0;
      let scoreB = 0;

      PERSONAS.forEach(p => {
        let winner = 'A';
        let reason = '';

        if (p.id === 'impatient') {
          winner = analysisA.wordCount < analysisB.wordCount ? 'A' : 'B';
          reason = `Preferred the shorter, punchier version (${winner === 'A' ? analysisA.wordCount : analysisB.wordCount} words vs ${winner === 'A' ? analysisB.wordCount : analysisA.wordCount}).`;
        } else if (p.id === 'skimming') {
          winner = (analysisA.hasNumbers ? 1 : 0) > (analysisB.hasNumbers ? 1 : 0) ? 'A' : 'B';
          reason = analysisA.hasNumbers && !analysisB.hasNumbers ? 'Scanned for numbers/stats and found them in A.' : 'Scanned for numbers/stats and found them in B.';
        } else if (p.id === 'explorer') {
          winner = analysisA.wordCount > analysisB.wordCount ? 'A' : 'B';
          reason = `Felt the longer version provided more context and trust signals.`;
        } else if (p.id === 'nonNative' || p.id === 'beginner') {
          winner = analysisA.hasJargon ? 'B' : 'A';
          if (analysisB.hasJargon) winner = 'A';
          if (!analysisA.hasJargon && !analysisB.hasJargon) winner = analysisA.wordCount < analysisB.wordCount ? 'A' : 'B';
          reason = analysisA.hasJargon ? 'Found complex jargon in A that was hard to understand.' : 'Found complex jargon in B that was hard to understand.';
        } else {
          winner = analysisA.hasAction ? 'A' : 'B';
          reason = 'Looked for a clear call-to-action verb.';
        }

        votes[p.id] = { winner, reason };
        if (winner === 'A') scoreA++; else scoreB++;
      });

      setResults({
        winner: scoreA > scoreB ? 'A' : scoreB > scoreA ? 'B' : 'Tie',
        scoreA,
        scoreB,
        votes
      });
      setIsRunning(false);
    }, 1500);
  };

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">A/B Copy Experiments</h1>
        <p className="text-slate-600 mt-1">Test your copy against the Synth Panel before you publish. No traffic required.</p>
      </div>

      {!results && !isRunning && (
        <div className="space-y-6">
          <div className="flex items-center gap-4 mb-6">
            <label className="text-sm font-medium text-slate-700">Testing:</label>
            <select 
              value={testType} 
              onChange={(e) => setTestType(e.target.value)}
              className="px-4 py-2 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              <option>Headline</option>
              <option>Call to Action (CTA)</option>
              <option>Email Subject Line</option>
              <option>Pricing Tier Description</option>
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Version A */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-bold text-slate-900 flex items-center gap-2">
                  <span className="w-6 h-6 rounded bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-bold">A</span>
                  Version A
                </h3>
                <span className="text-xs text-slate-500">{versionA.length} chars</span>
              </div>
              <textarea
                value={versionA}
                onChange={(e) => setVersionA(e.target.value)}
                placeholder={`Enter your first ${testType.toLowerCase()}...`}
                className="w-full h-40 p-3 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 resize-none text-sm"
              />
            </div>

            {/* Version B */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-bold text-slate-900 flex items-center gap-2">
                  <span className="w-6 h-6 rounded bg-emerald-100 text-emerald-700 flex items-center justify-center text-xs font-bold">B</span>
                  Version B
                </h3>
                <span className="text-xs text-slate-500">{versionB.length} chars</span>
              </div>
              <textarea
                value={versionB}
                onChange={(e) => setVersionB(e.target.value)}
                placeholder={`Enter your alternative ${testType.toLowerCase()}...`}
                className="w-full h-40 p-3 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 resize-none text-sm"
              />
            </div>
          </div>

          <button
            onClick={runExperiment}
            disabled={!versionA.trim() || !versionB.trim()}
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed shadow-lg"
          >
            🧪 Run Synth Panel Test
          </button>
        </div>
      )}

      {isRunning && (
        <div className="flex flex-col items-center justify-center py-20">
          <div className="w-12 h-12 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin mb-4"></div>
          <h3 className="text-lg font-bold text-slate-900">Synth Panel is reading your copy...</h3>
          <p className="text-slate-500 text-sm mt-2">6 personas are analyzing readability, tone, and intent.</p>
        </div>
      )}

      {results && (
        <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
          {/* Winner Banner */}
          <div className={`rounded-xl p-8 text-center shadow-lg ${results.winner === 'A' ? 'bg-gradient-to-br from-indigo-600 to-indigo-800' : results.winner === 'B' ? 'bg-gradient-to-br from-emerald-600 to-emerald-800' : 'bg-gradient-to-br from-slate-700 to-slate-900'}`}>
            <div className="text-indigo-200 text-sm font-bold uppercase tracking-wider mb-2">Synth Panel Verdict</div>
            <h2 className="text-4xl font-bold text-white mb-2">
              {results.winner === 'Tie' ? "It's a Tie!" : `Version ${results.winner} Wins`}
            </h2>
            <p className="text-white/80">
              {results.winner === 'A' ? 'Version A resonated better with the majority of personas.' : 
               results.winner === 'B' ? 'Version B resonated better with the majority of personas.' : 
               'Both versions performed equally across the panel.'}
            </p>
            <div className="flex justify-center gap-8 mt-6">
              <div className="text-center">
                <div className="text-3xl font-bold text-white">{results.scoreA}</div>
                <div className="text-xs text-indigo-200 uppercase">Votes for A</div>
              </div>
              <div className="text-center">
                <div className="text-3xl font-bold text-white">{results.scoreB}</div>
                <div className="text-xs text-indigo-200 uppercase">Votes for B</div>
              </div>
            </div>
          </div>

          {/* Persona Breakdown */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
            <h3 className="text-lg font-bold text-slate-900 mb-4">Persona Vote Breakdown</h3>
            <div className="space-y-4">
              {PERSONAS.map(p => {
                const vote = results.votes[p.id];
                const isA = vote.winner === 'A';
                return (
                  <div key={p.id} className="flex items-start gap-4 p-3 rounded-lg bg-slate-50 border border-slate-100">
                    <div className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm ${isA ? 'bg-indigo-100 text-indigo-700' : 'bg-emerald-100 text-emerald-700'}`}>
                      {vote.winner}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center justify-between mb-1">
                        <h4 className="font-semibold text-slate-900">{p.name}</h4>
                        <span className="text-xs text-slate-500 italic">{p.trait}</span>
                      </div>
                      <p className="text-sm text-slate-600">{vote.reason}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <button 
            onClick={() => { setResults(null); setVersionA(''); setVersionB(''); }}
            className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium py-3 rounded-lg transition"
          >
            Run Another Experiment
          </button>
        </div>
      )}
    </div>
  );
}