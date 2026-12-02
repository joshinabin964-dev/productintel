'use client';

import { useState } from 'react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { calculateReportScore } from '../../../lib/scoringEngine';
import { Issue } from '../../../lib/reportSchema';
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

const COLORS = { Critical: '#ef4444', Major: '#f97316', Minor: '#eab308', Informational: '#3b82f6' };
const CLASSIFICATION_COLORS = {
  Excellent: 'bg-emerald-100 text-emerald-800 border-emerald-200', Good: 'bg-blue-100 text-blue-800 border-blue-200',
  Average: 'bg-yellow-100 text-yellow-800 border-yellow-200', Poor: 'bg-orange-100 text-orange-800 border-orange-200',
  Critical: 'bg-red-100 text-red-800 border-red-200',
};

const TOTAL_CHECKS_PERFORMED = 32; 

export default function ReportDashboard() {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [error, setError] = useState('');
  const [hasRun, setHasRun] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [filter, setFilter] = useState('all');

  const scoreData = calculateReportScore(issues, TOTAL_CHECKS_PERFORMED);
  const passedTests = Math.max(0, TOTAL_CHECKS_PERFORMED - issues.length);
  const chartData = [
    { name: 'Passed', value: passedTests, color: '#10b981' },
    { name: 'Failed', value: issues.length, color: '#ef4444' },
  ];
  const totalTests = chartData.reduce((acc, curr) => acc + curr.value, 0);
  const passRate = totalTests > 0 ? ((passedTests / totalTests) * 100).toFixed(1) : '0.0';

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // 🔥 NEW: PDF Export Function
  const handlePrint = () => {
    window.print();
  };

  const runAudit = async () => {
    if (!url) return;
    setLoading(true); setError(''); setIssues([]); setHasRun(false); setFilter('all');

    try {
      const res = await fetch('/api/crawl', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Crawl failed.');
      if (!data.metrics || data.metrics.titleLength === undefined) throw new Error('Target returned invalid data.');

      const seo = runSeoAccessibilityAgent(data.metrics, url);
      const perf = runPerformanceAgent(data.metrics, url);
      const maint = runMaintainabilityAgent(data.metrics, url);
      const sec = runSecurityAgent(data.metrics.securityHeaders || {}, url);
      const social = runSocialAgent(data.metrics, url);
      const link = runLinkAgent(data.metrics.brokenLinks || [], url);
      const privacy = runPrivacyAgent(data.metrics, url); 
      const axeIssues = runAxeCoreAgent(data.metrics, url); 
      const impatientIssues = runImpatientPersonaAgent(data.metrics, url);
      const skimmingIssues = runSkimmingPersonaAgent(data.metrics, url); 
      const keyboardIssues = runKeyboardPersonaAgent(data.metrics, url); 
      const nonNativeIssues = runNonNativePersonaAgent(data.metrics, url); 
      const explorerIssues = runExplorerPersonaAgent(data.metrics, url); 
      
      setIssues([...seo, ...perf, ...maint, ...sec, ...social, ...link, ...privacy, ...axeIssues, ...impatientIssues, ...skimmingIssues, ...keyboardIssues, ...nonNativeIssues, ...explorerIssues]);
      setHasRun(true);
    } catch (err: any) { setError(err.message); } finally { setLoading(false); }
  };

  const filteredIssues = issues.filter((issue) => {
    if (filter === 'all') return true;
    if (filter === 'persona') return issue.title.includes('[Persona:');
    if (filter === 'lighthouse') return issue.title.includes('[CONFIRMED]');
    if (filter === 'technical') return !issue.title.includes('[Persona:') && !issue.title.includes('[CONFIRMED]');
    return true;
  });

  return (
    // 🔥 Print wrapper: ensures white background and proper padding when saving as PDF
    <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-6 print:bg-white print:p-8 print:max-w-none print:space-y-4">
      
      {/* 🔥 Hidden Print Header (Only shows in PDF) */}
      <div className="hidden print:flex items-center justify-between border-b border-slate-200 pb-4 mb-6">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-600 to-blue-600 flex items-center justify-center font-bold text-white text-sm">PI</div>
          <span className="font-bold text-slate-900 text-lg">ProductIntel Audit Report</span>
        </div>
        <div className="text-xs text-slate-500">Generated on {new Date().toLocaleDateString()}</div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 print:hidden">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-slate-900">Run New Audit</h2>
          {/* 🔥 NEW: Download PDF Button */}
          <button 
            onClick={handlePrint}
            disabled={!hasRun}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
            Download PDF
          </button>
        </div>
        <div className="flex gap-4">
          <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com" className="flex-1 px-4 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
          <button onClick={runAudit} disabled={loading || !url} className="bg-slate-900 hover:bg-slate-800 text-white font-medium px-6 py-2 rounded-lg transition disabled:opacity-50">
            {loading ? 'Crawling...' : 'Run Agents'}
          </button>
        </div>
        {error && <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>}
      </div>

      {hasRun && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 print:grid-cols-2 print:gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col items-center justify-center text-center print:border-0 print:p-4">
              <div className="text-sm font-medium text-slate-500 uppercase tracking-wider mb-2">Overall Quality Score</div>
              <div className="text-6xl font-bold text-slate-900 mb-3">{scoreData.overallScore}<span className="text-2xl text-slate-400">/100</span></div>
              <span className={`px-3 py-1 rounded-full text-xs font-bold border ${CLASSIFICATION_COLORS[scoreData.classification]}`}>{scoreData.classification}</span>
            </div>
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 print:border-0 print:p-4">
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3">AI Executive Summary</h3>
              <p className="text-slate-600 text-sm leading-relaxed">
                The audit performed <strong>{TOTAL_CHECKS_PERFORMED} strict checks</strong> on the target URL. 
                It found <strong>{scoreData.totalIssues} failures</strong>. 
                {scoreData.criticalCount > 0 && ` There are ${scoreData.criticalCount} critical defects requiring immediate attention.`} 
                {scoreData.overallScore < 50 && ' This site is currently failing basic standards.'}
              </p>
            </div>
          </div>

          {/* 🔥 Hide charts in PDF to keep it clean and 1-page focused */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 print:hidden">
            <h3 className="text-lg font-semibold text-slate-900 mb-4">Testing Execution Summary</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={chartData} cx="50%" cy="50%" innerRadius={60} outerRadius={90} paddingAngle={4} dataKey="value" stroke="none">
                      {chartData.map((entry, index) => <Cell key={`cell-${index}`} fill={entry.color} />)}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-4 bg-slate-50 rounded-lg border border-slate-100">
                    <div className="text-xs text-slate-500 uppercase font-bold">Total Checks</div>
                    <div className="text-2xl font-bold text-slate-900">{totalTests}</div>
                  </div>
                  <div className="p-4 bg-slate-50 rounded-lg border border-slate-100">
                    <div className="text-xs text-slate-500 uppercase font-bold">Pass Rate</div>
                    <div className="text-2xl font-bold text-emerald-600">{passRate}%</div>
                  </div>
                </div>
                <div className="space-y-2">
                  {chartData.map((item) => (
                    <div key={item.name} className="flex items-center justify-between text-sm">
                      <div className="flex items-center gap-2">
                        <div className="w-3 h-3 rounded-full" style={{ backgroundColor: item.color }}></div>
                        <span className="text-slate-700">{item.name}</span>
                      </div>
                      <span className="font-semibold text-slate-900">{item.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 print:border-0 print:p-4">
            <h3 className="text-lg font-semibold text-slate-900 mb-4">Defect Severity Summary</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 print:gap-2">
              <div className="p-5 rounded-xl border-l-4 border-red-500 bg-red-50/50 print:p-3">
                <div className="text-xs text-red-800 uppercase font-bold mb-1">Critical</div>
                <div className="text-3xl font-bold text-red-600">{scoreData.criticalCount}</div>
              </div>
              <div className="p-5 rounded-xl border-l-4 border-orange-500 bg-orange-50/50 print:p-3">
                <div className="text-xs text-orange-800 uppercase font-bold mb-1">Major</div>
                <div className="text-3xl font-bold text-orange-600">{scoreData.majorCount}</div>
              </div>
              <div className="p-5 rounded-xl border-l-4 border-yellow-500 bg-yellow-50/50 print:p-3">
                <div className="text-xs text-yellow-800 uppercase font-bold mb-1">Minor</div>
                <div className="text-3xl font-bold text-yellow-600">{scoreData.minorCount}</div>
              </div>
              <div className="p-5 rounded-xl border-l-4 border-blue-500 bg-blue-50/50 print:p-3">
                <div className="text-xs text-blue-800 uppercase font-bold mb-1">Informational</div>
                <div className="text-3xl font-bold text-blue-600">{scoreData.infoCount}</div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 print:border-0 print:p-0">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 print:hidden">
              <h3 className="text-lg font-semibold text-slate-900">Detailed Findings</h3>
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'all', label: 'All Findings' },
                  { id: 'technical', label: 'Technical Bugs' },
                  { id: 'persona', label: 'Persona Tests' },
                  { id: 'lighthouse', label: 'Verified by Lighthouse' },
                ].map((btn) => (
                  <button
                    key={btn.id}
                    onClick={() => setFilter(btn.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition border ${
                      filter === btn.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 🔥 Print-only header for findings */}
            <h3 className="hidden print:block text-xl font-bold text-slate-900 mb-4 border-b border-slate-200 pb-2">Detailed Findings</h3>

            {filteredIssues.length === 0 ? (
              <div className="text-center py-8 text-slate-500">
                {issues.length === 0 
                  ? `No issues found. The site passed all ${TOTAL_CHECKS_PERFORMED} checks.` 
                  : `No findings match the "${filter}" filter.`}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredIssues.map((issue) => (
                  // 🔥 print:break-inside-avoid prevents a finding from being cut in half across two pages
                  <div key={issue.id} className="border border-slate-100 rounded-lg p-4 hover:bg-slate-50 transition print:border-0 print:p-3 print:mb-3 print:break-inside-avoid">
                    <div className="flex items-start justify-between mb-2">
                      <div className="flex items-center gap-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase text-white print:text-[9px]`} style={{ backgroundColor: COLORS[issue.severity] }}>{issue.severity}</span>
                        <h4 className="font-semibold text-slate-900 flex items-center gap-2 flex-wrap text-sm print:text-xs">
                          {issue.title}
                          {issue.title.includes('[CONFIRMED]') && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[9px] font-bold uppercase border border-indigo-200 print:hidden">Verified by Lighthouse</span>
                          )}
                          {issue.title.includes('[Persona:') && (
                            <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 text-[9px] font-bold uppercase border border-purple-200 print:hidden">Persona Test</span>
                          )}
                        </h4>
                      </div>
                      <span className="text-xs text-slate-500 print:text-[10px]">{issue.department}</span>
                    </div>
                    <p className="text-sm text-slate-600 mb-2 print:text-xs print:mb-1">{issue.description}</p>
                    <div className="flex flex-col gap-2 text-xs text-slate-500 print:text-[10px]">
                      <span><strong>Evidence:</strong> {issue.evidence}</span>
                      {issue.recommendedFix && (
                        <div className="flex items-center justify-between bg-slate-50 p-2 rounded border border-slate-200 print:bg-transparent print:p-0 print:border-0">
                          <span><strong>Fix:</strong> {issue.recommendedFix}</span>
                          {/* 🔥 Hide copy button in PDF */}
                          <button 
                            onClick={() => handleCopy(issue.recommendedFix!, issue.id)}
                            className="ml-4 bg-slate-900 hover:bg-slate-800 text-white text-[10px] px-2 py-1 rounded transition whitespace-nowrap print:hidden"
                          >
                            {copiedId === issue.id ? 'Copied!' : 'Copy Fix'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}