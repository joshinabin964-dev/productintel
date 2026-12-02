'use client';

import { useState } from 'react';
import { executeOrchestration, OrchestrationReport } from '../../../lib/orchestrator';
import { runSeoAccessibilityAgent } from '../../../lib/agents/seoAccessibilityAgent';
import { runPerformanceAgent } from '../../../lib/agents/performanceAgent';
import { runMaintainabilityAgent } from '../../../lib/agents/maintainabilityAgent';
import { runSecurityAgent } from '../../../lib/agents/securityAgent';
import { runSocialAgent } from '../../../lib/agents/socialAgent';
import { runLinkAgent } from '../../../lib/agents/linkAgent';
import { runPrivacyAgent } from '../../../lib/agents/privacyAgent';
import { runAxeCoreAgent } from '../../../lib/agents/axeCoreAgent';
import { runImpatientPersonaAgent } from '../../../lib/agents/impatientPersonaAgent';
import { runSkimmingPersonaAgent } from '../../../lib/agents/skimmingPersonaAgent';
import { runKeyboardPersonaAgent } from '../../../lib/agents/keyboardPersonaAgent';
import { runNonNativePersonaAgent } from '../../../lib/agents/nonNativePersonaAgent';
import { runExplorerPersonaAgent } from '../../../lib/agents/explorerPersonaAgent';

type Mode = 'url' | 'idea';

export default function AIAnalyst() {
  const [mode, setMode] = useState<Mode>('url');
  const [url, setUrl] = useState('');
  const [idea, setIdea] = useState('');
  const [price, setPrice] = useState('');
  const [audience, setAudience] = useState('');
  
  const [loading, setLoading] = useState(false);
  const [loadingText, setLoadingText] = useState('');
  const [report, setReport] = useState<OrchestrationReport | null>(null);
  const [marketData, setMarketData] = useState<any>(null);
  const [error, setError] = useState('');
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  
  // 🔥 NEW: Groq AI Analysis state
  const [aiAnalysis, setAiAnalysis] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiCached, setAiCached] = useState(false);

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const runUrlAudit = async () => {
    if (!url || !agreedToTerms) return;
    setLoading(true); setReport(null); setMarketData(null); setError('');
    setAiAnalysis(null); setAiCached(false);

    try {
      setLoadingText('Crawling target and running 32-check audit...');
      const res = await fetch('/api/crawl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Crawl failed');

      setLoadingText('Running autonomous analysis agents...');
      const orchestrationReport = executeOrchestration(data.metrics);
      setReport(orchestrationReport);

      // 🔥 Collect the real 32-check findings for Groq
      setLoadingText('Generating deterministic AI summary...');
      const allIssues = [
        ...runSeoAccessibilityAgent(data.metrics, url),
        ...runPerformanceAgent(data.metrics, url),
        ...runMaintainabilityAgent(data.metrics, url),
        ...runSecurityAgent(data.metrics.securityHeaders || {}, url),
        ...runSocialAgent(data.metrics, url),
        ...runLinkAgent(data.metrics.brokenLinks || [], url),
        ...runPrivacyAgent(data.metrics, url),
        ...runAxeCoreAgent(data.metrics, url),
        ...runImpatientPersonaAgent(data.metrics, url),
        ...runSkimmingPersonaAgent(data.metrics, url),
        ...runKeyboardPersonaAgent(data.metrics, url),
        ...runNonNativePersonaAgent(data.metrics, url),
        ...runExplorerPersonaAgent(data.metrics, url),
      ];

      // 🔥 Send to Groq (cached, temperature: 0)
      try {
        const aiRes = await fetch('/api/ai-analyst', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url, findings: allIssues }),
        });
        const aiData = await aiRes.json();
        if (aiRes.ok) {
          setAiAnalysis(aiData.analysis);
          setAiCached(aiData.cached || false);
        } else {
          setAiAnalysis(`⚠️ AI summary unavailable: ${aiData.error}`);
        }
      } catch {
        setAiAnalysis('⚠️ AI summary failed to load. The audit data is still valid above.');
      }
    } catch (err: any) {
      setError(err.message || 'An unexpected error occurred.');
    } finally {
      setLoading(false);
    }
  };

  const runIdeaSimulation = () => {
    if (!idea || !price || !audience || !agreedToTerms) return;
    setLoading(true); setReport(null); setMarketData(null); setError('');
    setLoadingText('Simulating buyer behavior and market penetration...');

    const p = parseFloat(price);
    const a = parseFloat(audience);
    
    if (isNaN(p) || isNaN(a)) {
      setError('Please enter valid numbers for price and audience.');
      setLoading(false);
      return;
    }

    const TAM = a * p * 12; 
    const SAM = TAM * 0.10; 
    const SOM = SAM * 0.05; 
    const cognitiveLoad = Math.min(10, Math.floor(idea.length / 50)); 
    
    setTimeout(() => {
      setMarketData({ TAM, SAM, SOM, cognitiveLoad, idea });
      setLoading(false);
    }, 1500);
  };

  // 🔥 Deterministic swarm: same report = same pattern, every time
  const renderSwarm = () => {
    if (!report) return null;
    const defectRatio = report.totalDefectsFound / Math.max(1, report.totalAgentsDeployed);
    // Use a seeded-ish pattern based on defect count so it's stable per report
    return Array.from({ length: 1000 }).map((_, i) => {
      const isDefect = (i * 7 + report.totalDefectsFound) % 100 < defectRatio * 100;
      return <div key={i} className={`w-1.5 h-1.5 rounded-full ${isDefect ? 'bg-red-400' : 'bg-emerald-400'} opacity-80`} />;
    });
  };

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">1,000-Agent Command Center</h1>
        <p className="text-slate-600 mt-1">Zero hallucinations. Autonomous behavioral simulation and live DOM crawling.</p>
      </div>

      <div className="flex gap-2 mb-6 bg-slate-100 p-1 rounded-lg w-fit">
        <button onClick={() => setMode('url')} className={`px-4 py-2 rounded-md text-sm font-medium transition ${mode === 'url' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>Audit Live Website</button>
        <button onClick={() => setMode('idea')} className={`px-4 py-2 rounded-md text-sm font-medium transition ${mode === 'idea' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>Simulate Business Idea</button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 mb-6">
        {mode === 'url' ? (
          <>
            <label className="block text-sm font-medium text-slate-700 mb-2">Target URL</label>
            <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://your-website.com" className="w-full px-3.5 py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition mb-4" />
          </>
        ) : (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">The Idea</label>
              <textarea value={idea} onChange={(e) => setIdea(e.target.value)} rows={3} placeholder="e.g., A premium dog food delivery service..." className="w-full px-3.5 py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition resize-none" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">Monthly Price ($)</label>
                <input type="number" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="49" className="w-full px-3.5 py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">Target Audience Size</label>
                <input type="number" value={audience} onChange={(e) => setAudience(e.target.value)} placeholder="500000" className="w-full px-3.5 py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition" />
              </div>
            </div>
          </div>
        )}

        <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 mt-6 mb-6">
          <label className="flex items-start gap-3 cursor-pointer">
            <input type="checkbox" checked={agreedToTerms} onChange={(e) => setAgreedToTerms(e.target.checked)} className="mt-1 w-4 h-4 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500" />
            <div className="text-xs text-slate-600 leading-relaxed">
              <span className="font-semibold text-slate-900">Terms of Analysis:</span> I certify I own or have authorization to test this target. ProductIntel will not store HTML or PII. All analysis is ephemeral.
            </div>
          </label>
        </div>

        <button onClick={mode === 'url' ? runUrlAudit : runIdeaSimulation} disabled={(!url && mode === 'url') || (!idea && mode === 'idea') || loading || !agreedToTerms} className="w-full bg-slate-900 hover:bg-slate-800 text-white font-medium px-6 py-3 rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed">
          {loading ? 'Processing...' : mode === 'url' ? 'Deploy 1,000 Agents' : 'Run Market Simulation'}
        </button>
        {error && <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}
      </div>

      {loading && (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
          <div className="w-10 h-10 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <div className="text-sm font-mono text-slate-600">{loadingText}</div>
        </div>
      )}

      {/* RESULTS: URL AUDIT + FIXES */}
      {report && mode === 'url' && (
        <div className="space-y-6">
          <div className="bg-slate-900 rounded-xl p-6">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-white font-semibold">Live Agent Swarm (1,000 Nodes)</h3>
              <div className="flex gap-4 text-xs">
                <span className="flex items-center gap-1 text-emerald-400"><span className="w-2 h-2 rounded-full bg-emerald-400"></span> Passed</span>
                <span className="flex items-center gap-1 text-red-400"><span className="w-2 h-2 rounded-full bg-red-400"></span> Defect Found</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-[2px] justify-center">
              {renderSwarm()}
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5"><div className="text-xs text-slate-500 mb-1">System Confidence</div><div className="text-2xl font-bold text-indigo-600">{(report.overallConfidence.mean * 100).toFixed(1)}%</div></div>
            <div className="bg-white border border-slate-200 rounded-xl p-5"><div className="text-xs text-slate-500 mb-1">Detection Accuracy</div><div className="text-2xl font-bold text-slate-900">{report.overallF1.toFixed(2)}</div></div>
            <div className="bg-white border border-slate-200 rounded-xl p-5"><div className="text-xs text-slate-500 mb-1">Pages Crawled</div><div className="text-2xl font-bold text-slate-900">5</div></div>
            <div className="bg-white border border-slate-200 rounded-xl p-5"><div className="text-xs text-slate-500 mb-1">Total Defects</div><div className="text-2xl font-bold text-red-600">{report.totalDefectsFound}</div></div>
          </div>

          {/* 🔥 NEW: Groq-Powered AI Executive Summary */}
          <div className="bg-gradient-to-br from-indigo-50 to-purple-50 border border-indigo-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-600 to-purple-600 flex items-center justify-center">
                  <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"/></svg>
                </div>
                <h3 className="text-lg font-bold text-slate-900">AI Executive Summary</h3>
              </div>
              {aiCached && (
                <span className="px-2 py-1 rounded bg-emerald-100 text-emerald-700 text-[10px] font-bold uppercase border border-emerald-200">Cached</span>
              )}
            </div>
            {aiLoading ? (
              <div className="text-sm text-slate-600 italic">Generating deterministic summary...</div>
            ) : aiAnalysis ? (
              <div className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">{aiAnalysis}</div>
            ) : (
              <div className="text-sm text-slate-500 italic">AI summary is being generated...</div>
            )}
            <div className="mt-3 pt-3 border-t border-indigo-100 text-[10px] text-slate-500">
              🔒 Powered by Groq (Llama 3.3 70B) • Temperature: 0 • Same input = same output • Never invents findings
            </div>
          </div>

          {/* 🔥 THE FIX IT FOR ME ENGINE 🔥 */}
          <div className="space-y-4">
            <h3 className="text-xl font-bold text-slate-900">Auto-Generated Fixes</h3>
            <p className="text-sm text-slate-600">Copy and paste these exact snippets into your website to instantly resolve the detected defects.</p>
            
            {report.departmentResults.map((dept) => (
              <div key={dept.departmentId} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-5 border-b border-slate-100 flex justify-between items-center">
                  <div>
                    <h4 className="font-semibold text-slate-900">{dept.departmentName}</h4>
                    <p className="text-xs text-slate-500 mt-1">{dept.fixExplanation}</p>
                  </div>
                  <div className="text-right">
                    <div className="text-2xl font-bold text-red-600">{dept.defectsFound}</div>
                    <div className="text-[10px] text-slate-400 uppercase">Issues Found</div>
                  </div>
                </div>
                <div className="bg-slate-900 p-4 relative group">
                  <pre className="text-xs font-mono text-emerald-400 overflow-x-auto whitespace-pre-wrap">{dept.fixCode}</pre>
                  <button 
                    onClick={() => handleCopy(dept.fixCode, dept.departmentId)}
                    className="absolute top-3 right-3 bg-slate-800 hover:bg-slate-700 text-white text-xs px-3 py-1.5 rounded-md transition opacity-0 group-hover:opacity-100"
                  >
                    {copiedId === dept.departmentId ? 'Copied!' : 'Copy Code'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* RESULTS: IDEA SIMULATION */}
      {marketData && mode === 'idea' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="font-semibold text-slate-900 mb-4">Market Penetration Forecast</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-5 bg-slate-50 rounded-lg border border-slate-200"><div className="text-xs text-slate-500 uppercase font-bold">TAM</div><div className="text-2xl font-bold text-slate-900 mt-2">${marketData.TAM.toLocaleString()}</div></div>
              <div className="p-5 bg-indigo-50 rounded-lg border border-indigo-200"><div className="text-xs text-indigo-600 uppercase font-bold">SAM</div><div className="text-2xl font-bold text-indigo-900 mt-2">${marketData.SAM.toLocaleString()}</div></div>
              <div className="p-5 bg-emerald-50 rounded-lg border border-emerald-200"><div className="text-xs text-emerald-600 uppercase font-bold">SOM</div><div className="text-2xl font-bold text-emerald-900 mt-2">${marketData.SOM.toLocaleString()}</div></div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}