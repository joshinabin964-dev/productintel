'use client';
import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';

type ReportType = 'all' | 'chat' | 'sim' | 'spy' | 'review';

interface UnifiedReport {
  id: string;
  type: 'chat' | 'sim' | 'spy' | 'review';
  title: string;
  subtitle?: string;
  date: string;
  metric?: string;
  metricColor?: string;
  rawData?: any;
}

export default function ExportVault() {
  const [reports, setReports] = useState<UnifiedReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<ReportType>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    loadAllReports();
  }, []);

  const loadAllReports = async () => {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const headers = { 'x-user-id': user.id };

    try {
      // 1. Fetch Chat Sessions
      const chatRes = await fetch('/api/ai-strategist', { headers });
      const chatData = await chatRes.json();
      const chats: UnifiedReport[] = (chatData.sessions || []).map((s: any) => ({
        id: `chat-${s.id}`,
        type: 'chat',
        title: s.title || 'Untitled Chat Session',
        subtitle: 'AI Lab Conversation',
        date: s.updated_at || s.created_at,
        rawData: s
      }));

      // 2. Fetch Simulations
      const simRes = await fetch('/api/simulator', { headers });
      const simData = await simRes.json();
      const sims: UnifiedReport[] = (Array.isArray(simData) ? simData : []).map((s: any) => ({
        id: `sim-${s.id}`,
        type: 'sim',
        title: s.product_description || 'Untitled Simulation',
        subtitle: '1,000 AI Customers',
        date: s.created_at,
        metric: `Score: ${s.validation_score || 0}/100`,
        metricColor: (s.validation_score || 0) > 70 ? 'text-emerald-600' : (s.validation_score || 0) > 40 ? 'text-amber-600' : 'text-red-600',
        rawData: s
      }));

      // 3. Fetch Competitors (Spy & Review)
      const spyRes = await fetch('/api/competitor-spy', { headers });
      const spyData = await spyRes.json();
      const spies: UnifiedReport[] = (Array.isArray(spyData) ? spyData : []).map((c: any) => ({
        id: `spy-${c.id}`,
        type: 'spy',
        title: c.name || c.url,
        subtitle: 'Competitor Deep Dive',
        date: c.created_at,
        metric: c.status === 'completed' ? '✅ Completed' : '⏳ Pending',
        metricColor: c.status === 'completed' ? 'text-emerald-600' : 'text-amber-600',
        rawData: c
      }));

      const reviews: UnifiedReport[] = (Array.isArray(spyData) ? spyData : [])
        .filter((c: any) => c.review_analysis)
        .map((c: any) => ({
          id: `review-${c.id}`,
          type: 'review',
          title: c.name || c.url,
          subtitle: 'Review Analysis',
          date: c.created_at,
          metric: c.review_analysis.source === 'live' ? '🔴 Live Reviews' : '🧠 AI Synthesis',
          metricColor: 'text-indigo-600',
          rawData: c
        }));

      // Merge and sort by date (newest first)
      const all = [...chats, ...sims, ...spies, ...reviews].sort((a, b) => 
        new Date(b.date).getTime() - new Date(a.date).getTime()
      );

      setReports(all);
    } catch (error) {
      console.error('Failed to load reports:', error);
    } finally {
      setLoading(false);
    }
  };

  const filteredReports = filter === 'all' 
    ? reports 
    : reports.filter(r => r.type === filter);

  const getIcon = (type: string) => {
    switch (type) {
      case 'chat': return '💬';
      case 'sim': return '🧪';
      case 'spy': return '🕵️';
      case 'review': return '⭐';
      default: return '📄';
    }
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-slate-500">
        <div className="w-8 h-8 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin mx-auto mb-4"></div>
        Loading your intelligence vault...
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">📁 Export Vault</h1>
        <p className="text-slate-600 mt-1">Your complete intelligence history. View, analyze, and track past reports.</p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2 mb-6">
        {(['all', 'chat', 'sim', 'spy', 'review'] as ReportType[]).map((type) => (
          <button
            key={type}
            onClick={() => setFilter(type)}
            className={`px-4 py-2 text-sm font-medium rounded-lg transition ${
              filter === type 
                ? 'bg-indigo-600 text-white shadow-md' 
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            {type === 'all' ? 'All Activity' : 
             type === 'chat' ? '💬 AI Lab' : 
             type === 'sim' ? '🧪 Simulator' : 
             type === 'spy' ? '🕵️ Competitor Spy' : '⭐ Review Analyzer'}
          </button>
        ))}
      </div>

      {/* Timeline */}
      {filteredReports.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <div className="text-6xl mb-4">📭</div>
          <h3 className="text-xl font-bold text-slate-900 mb-2">No reports yet</h3>
          <p className="text-slate-600 max-w-md mx-auto">
            Run a simulation, chat with the AI, or spy on a competitor to start building your intelligence vault.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredReports.map((report) => {
            const isExpanded = expandedId === report.id;
            return (
              <div 
                key={report.id} 
                className="bg-white border border-slate-200 rounded-xl shadow-sm hover:shadow-md transition overflow-hidden"
              >
                <div 
                  className="p-5 flex items-center justify-between cursor-pointer"
                  onClick={() => setExpandedId(isExpanded ? null : report.id)}
                >
                  <div className="flex items-center gap-4">
                    <div className="text-3xl">{getIcon(report.type)}</div>
                    <div>
                      <div className="font-semibold text-slate-900 truncate max-w-xs sm:max-w-md">{report.title}</div>
                      <div className="text-xs text-slate-500 mt-0.5">{report.subtitle} • {new Date(report.date).toLocaleDateString()}</div>
                    </div>
                  </div>
                  {report.metric && (
                    <div className={`text-sm font-bold ${report.metricColor}`}>
                      {report.metric}
                    </div>
                  )}
                </div>

                {/* Expanded Details */}
                {isExpanded && (
                  <div className="border-t border-slate-100 bg-slate-50 p-5">
                    {report.type === 'sim' && report.rawData && (
                      <div className="grid grid-cols-3 gap-4 text-center">
                        <div className="bg-white p-3 rounded-lg border border-slate-200">
                          <div className="text-xs text-slate-500 uppercase">Buy</div>
                          <div className="text-xl font-bold text-emerald-600">{report.rawData.buy_percentage || 0}%</div>
                        </div>
                        <div className="bg-white p-3 rounded-lg border border-slate-200">
                          <div className="text-xs text-slate-500 uppercase">Maybe</div>
                          <div className="text-xl font-bold text-amber-600">{report.rawData.maybe_percentage || 0}%</div>
                        </div>
                        <div className="bg-white p-3 rounded-lg border border-slate-200">
                          <div className="text-xs text-slate-500 uppercase">Pass</div>
                          <div className="text-xl font-bold text-red-600">{report.rawData.pass_percentage || 0}%</div>
                        </div>
                      </div>
                    )}
                    {report.type === 'spy' && report.rawData?.analysis && (
                      <div className="text-sm text-slate-700">
                        <strong>Kill Shot:</strong> {report.rawData.analysis.kill_shot || 'N/A'}
                      </div>
                    )}
                    {report.type === 'review' && report.rawData?.review_analysis && (
                      <div className="text-sm text-slate-700">
                        <strong>Top Complaint:</strong> {report.rawData.review_analysis.what_users_hate?.[0] || 'N/A'}
                      </div>
                    )}
                    {report.type === 'chat' && (
                      <div className="text-sm text-slate-700 italic">
                        Chat session history. Navigate to the AI Lab tab to view the full conversation.
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}