'use client';
import { useState, useRef, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { PieChart, Pie, Cell, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend } from 'recharts';

const SUGGESTED_ACTIONS = [
  "Analyze my market size", "Find competitor weaknesses", "Audit my website SEO",
  "Evaluate business idea", "Scan for complaints", "Generate SWOT analysis"
];

interface Message {
  id?: string; role: 'user' | 'assistant'; content: string;
  metadata?: { isLive?: boolean; intent?: string; fileName?: string };
}
interface Session { id: string; title: string; updated_at: string; }
interface SimResult {
  id?: string;
  validation_score: number; buy_percentage: number; pass_percentage: number;
  maybe_percentage: number; segment_results: any[]; final_report: string; status: string; progress: number;
  product_description?: string; created_at?: string;
}

export default function AIMarketStrategist() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [attachedFile, setAttachedFile] = useState<{ name: string; content: string } | null>(null);

  const [activeTab, setActiveTab] = useState<'chat' | 'simulator'>('chat');
  const [simMode, setSimMode] = useState<'url' | 'connected' | 'manual'>('url');
  const [simUrl, setSimUrl] = useState('');
  const [simInput, setSimInput] = useState('');
  const [connectedUrl, setConnectedUrl] = useState('');
  const [simLoading, setSimLoading] = useState(false);
  const [simResult, setSimResult] = useState<SimResult | null>(null);
  const [simProgress, setSimProgress] = useState(0);

  const [isCached, setIsCached] = useState(false);
  const [cachedMessage, setCachedMessage] = useState('');

  const [pastSimulations, setPastSimulations] = useState<any[]>([]);
  const [credits, setCredits] = useState(0);
  const [showPaywall, setShowPaywall] = useState(false);
  const [showCreditsModal, setShowCreditsModal] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const [aiStatus, setAiStatus] = useState('');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);
  useEffect(() => {
    loadSessions();
    loadCredits();
    loadConnectedProduct();
    loadPastSimulations();
  }, []);

  const loadConnectedProduct = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await supabase.from('onboarding').select('product_url').eq('user_id', user.id).single();
    if (data?.product_url) setConnectedUrl(data.product_url);
  };

  const loadCredits = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await supabase.from('profiles').select('credits').eq('id', user.id).single();
    if (data) setCredits(data.credits);
  };

  const loadSessions = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    try {
      const res = await fetch('/api/ai-strategist', { headers: { 'x-user-id': user.id } });
      const data = await res.json();
      if (data.sessions) setSessions(data.sessions);
    } catch (e) { console.error(e); }
  };

  const loadSession = async (id: string) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    try {
      const res = await fetch(`/api/ai-strategist?sessionId=${id}`, { headers: { 'x-user-id': user.id } });
      const data = await res.json();
      if (data.messages) { setMessages(data.messages); setSessionId(id); setMobileSidebarOpen(false); }
    } catch (e) { console.error(e); }
  };

  const loadPastSimulations = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    try {
      const res = await fetch('/api/simulator', { headers: { 'x-user-id': user.id } });
      const data = await res.json();
      if (Array.isArray(data)) setPastSimulations(data);
    } catch (e) { console.error(e); }
  };

  const loadSingleSimulation = async (id: string) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    try {
      const res = await fetch(`/api/simulator?id=${id}`, { headers: { 'x-user-id': user.id } });
      const data = await res.json();
      if (data && data.status === 'completed') {
        setSimResult(data);
        setIsCached(false);
        setCachedMessage('');
        setActiveTab('simulator');
        setMobileSidebarOpen(false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (e) { console.error(e); }
  };

  const startNewSession = () => { setMessages([]); setSessionId(null); setInput(''); setAttachedFile(null); };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const allowedTypes = ['text/csv', 'text/plain', 'application/json', 'text/markdown'];
    if (!allowedTypes.includes(file.type) && !file.name.endsWith('.csv') && !file.name.endsWith('.txt')) {
      alert('Please upload a CSV, TXT, or JSON file.');
      return;
    }
    if (file.size > 1024 * 1024) {
      alert('File is too large. Please upload a file smaller than 1MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      setAttachedFile({ name: file.name, content: event.target?.result as string });
    };
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleExport = () => { if (messages.length === 0 && !simResult) return; setIsExporting(true); };
  const handlePrint = () => { window.print(); };

  const sendMessage = async (text?: string) => {
    const msgText = text || input;
    if (!msgText.trim() || loading) return;
    if (credits <= 0) { setShowPaywall(true); return; }

    const userMsg: Message = { role: 'user', content: attachedFile ? `[Uploaded: ${attachedFile.name}]\n${msgText}` : msgText, metadata: { fileName: attachedFile?.name } };
    setMessages(prev => [...prev, userMsg]);
    setInput(''); setLoading(true); setAttachedFile(null);
    setAiStatus('');
    const streamingMsgId = `streaming-${Date.now()}`;
    setMessages(prev => [...prev, { id: streamingMsgId, role: 'assistant', content: '', metadata: {} }]);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }
    try {
      const res = await fetch('/api/ai-strategist', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-user-id': user.id },
        body: JSON.stringify({ message: msgText, history: messages, sessionId, fileContent: attachedFile?.content, fileName: attachedFile?.name })
      });

      if (res.status === 402) { setShowPaywall(true); setLoading(false); setAiStatus(''); return; }
      if (!res.ok) throw new Error('Failed');

      const reader = res.body?.getReader(); const decoder = new TextDecoder(); let accumulatedContent = '';
      if (reader) {
        while (true) {
          const { done, value } = await reader.read(); if (done) break;
          const chunk = decoder.decode(value, { stream: true });
          const lines = chunk.split('\n').filter(line => line.startsWith('data: '));
          for (const line of lines) {
            const dataStr = line.replace('data: ', '');
            try {
              const parsed = JSON.parse(dataStr);
              if (parsed.status && parsed.message) {
                setAiStatus(parsed.message);
              }
              else if (parsed.token) {
                accumulatedContent += parsed.token;
                setAiStatus('');
                setMessages(prev => prev.map(msg => msg.id === streamingMsgId ? { ...msg, content: accumulatedContent } : msg));
              }
              else if (parsed.done) {
                setAiStatus('');
                setMessages(prev => prev.map(msg => msg.id === streamingMsgId ? { ...msg, content: accumulatedContent, metadata: { isLive: parsed.usedLiveScan, intent: parsed.intent } } : msg));
                setSessionId(parsed.sessionId); if (!sessionId) loadSessions();
                loadCredits();
              }
            } catch (e) {}
          }
        }
      }
    } catch (err: any) { setMessages(prev => prev.map(msg => msg.id === streamingMsgId ? { ...msg, content: `⚠️ Error: ${err.message}` } : msg)); setAiStatus(''); }
    finally { setLoading(false); }
  };

  const runSimulation = async () => {
    if (simLoading) return;
    if (credits < 10) { setShowPaywall(true); return; }

    if (simMode === 'url' && !simUrl.trim()) return alert('Please enter a URL');
    if (simMode === 'connected' && !connectedUrl) return alert('No connected product found');
    if (simMode === 'manual' && !simInput.trim()) return alert('Please enter a description');

    setSimLoading(true); setSimResult(null); setSimProgress(0);
    setIsCached(false); setCachedMessage('');
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const payload: any = {};
    if (simMode === 'url') payload.url = simUrl;
    else if (simMode === 'connected') payload.url = connectedUrl;
    else if (simMode === 'manual') payload.productDescription = simInput;

    try {
      const res = await fetch('/api/simulator', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-user-id': user.id },
        body: JSON.stringify(payload)
      });

      if (res.status === 402) { setShowPaywall(true); setSimLoading(false); return; }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      if (data.cached) {
        setIsCached(true);
        setCachedMessage(data.message || 'Loaded from 24h cache — 0 credits used.');
        setSimResult(data);
        setSimLoading(false);
        return;
      }

      const simId = data.simulationId;
      const poll = setInterval(async () => {
        const pollRes = await fetch(`/api/simulator?id=${simId}`, { headers: { 'x-user-id': user.id } });
        const pollData = await pollRes.json();
        setSimProgress(pollData.progress);
        if (pollData.status === 'completed') {
          clearInterval(poll);
          setSimResult(pollData);
          setIsCached(false);
          setCachedMessage('');
          setSimLoading(false);
          loadCredits();
          loadPastSimulations();
        }
      }, 2000);
    } catch (err: any) { alert(err.message); setSimLoading(false); }
  };

  const getAvgMetrics = () => {
    if (!simResult?.segment_results?.length) return { price: 0, trust: 0, confidence: 0 };
    const segments = simResult.segment_results;
    const price = segments.reduce((sum, s) => sum + (Number(s.price_sensitivity) || 5), 0) / segments.length;
    const trust = segments.reduce((sum, s) => sum + (Number(s.trust_deficit) || 5), 0) / segments.length;
    const confidence = segments.reduce((sum, s) => sum + (Number(s.confidence_score) || 5), 0) / segments.length;
    return { price: Math.round(price), trust: Math.round(trust), confidence: Math.round(confidence) };
  };

  const getHostileSegments = () => {
    if (!simResult?.segment_results) return [];
    return simResult.segment_results.filter(s => s.hostile === true);
  };

  const getFriendlySegments = () => {
    if (!simResult?.segment_results) return [];
    return simResult.segment_results.filter(s => s.hostile !== true);
  };

  const getMetricColor = (value: number, invert = false) => {
    if (invert) {
      if (value >= 7) return 'bg-emerald-500';
      if (value >= 4) return 'bg-amber-500';
      return 'bg-red-500';
    }
    if (value >= 7) return 'bg-red-500';
    if (value >= 4) return 'bg-amber-500';
    return 'bg-emerald-500';
  };

  const pieData = simResult ? [
    { name: 'Will Buy', value: simResult.buy_percentage, color: '#10b981' },
    { name: 'Maybe', value: simResult.maybe_percentage, color: '#f59e0b' },
    { name: 'Will Pass', value: simResult.pass_percentage, color: '#ef4444' }
  ] : [];

  const barData = simResult?.segment_results.map(seg => ({
    name: seg.tribe.split(' ').slice(0, 2).join(' '),
    confidence: Number(seg.confidence_score) || 5,
    price_sensitivity: Number(seg.price_sensitivity) || 5
  })) || [];

  const markdownComponents = {
    h2: ({ children }: any) => { const text = String(children); const icon = text.match(/^(🧠|📊|🔍|💥|🚀|⚠️|✅|🎯|🛠️|📏)/)?.[1] || '📌'; const title = text.replace(/^[^\w\s]*\s*/, '').toUpperCase(); return (<div className="flex items-center gap-2 mt-6 mb-3 pb-2 border-b border-slate-100"><span className="text-lg">{icon}</span><h4 className="font-bold text-slate-800 uppercase tracking-wide text-xs">{title}</h4></div>); },
    table: ({ children }: any) => (<div className="overflow-x-auto my-4 border border-slate-200 rounded-lg"><table className="min-w-full divide-y divide-slate-200 text-sm">{children}</table></div>),
    thead: ({ children }: any) => <thead className="bg-slate-50">{children}</thead>,
    th: ({ children }: any) => <th className="px-4 py-2 text-left font-semibold text-slate-700">{children}</th>,
    td: ({ children }: any) => <td className="px-4 py-2 text-slate-600 border-t border-slate-100">{children}</td>,
    ul: ({ children }: any) => <ul className="list-disc ml-5 space-y-1 my-3 text-slate-700">{children}</ul>,
    ol: ({ children }: any) => <ol className="list-decimal ml-5 space-y-1 my-3 text-slate-700">{children}</ol>,
    li: ({ children }: any) => <li className="pl-1 text-slate-700">{children}</li>,
    p: ({ children }: any) => <p className="mb-3 text-slate-700 leading-relaxed">{children}</p>,
    strong: ({ children }: any) => <strong className="font-semibold text-slate-900">{children}</strong>,
    code: ({ className, children, ...props }: any) => { const isInline = !className; if (isInline) return <code className="bg-slate-100 text-indigo-600 px-1.5 py-0.5 rounded text-xs font-mono" {...props}>{children}</code>; return (<pre className="bg-slate-900 text-slate-100 p-4 rounded-lg overflow-x-auto my-4 text-sm font-mono"><code {...props}>{children}</code></pre>); },
  };

  const avgMetrics = getAvgMetrics();
  const hostileSegments = getHostileSegments();
  const friendlySegments = getFriendlySegments();

  return (
    <div className="min-h-[100dvh] bg-white relative flex flex-col lg:flex-row">
      <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" accept=".csv,.txt,.json,.md" />

      {/* 🔥 MOBILE SIDEBAR OVERLAY */}
      {mobileSidebarOpen && <div onClick={() => setMobileSidebarOpen(false)} className="lg:hidden fixed inset-0 bg-black/40 backdrop-blur-sm z-30" />}

      {/* 🔥 SIDEBAR: Slide-in drawer on mobile, fixed on desktop */}
      <aside className={`${mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'} lg:translate-x-0 fixed lg:sticky top-0 left-0 z-40 h-[100dvh] w-64 max-w-[85vw] border-r border-slate-200 bg-slate-50 flex flex-col transition-transform duration-300 ease-in-out print:hidden`}>
        <div className="p-4 border-b border-slate-200 bg-white">
          <button
            onClick={activeTab === 'chat' ? startNewSession : () => { setSimResult(null); setIsCached(false); setCachedMessage(''); }}
            className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium transition flex items-center justify-center gap-2 shadow-sm"
          >
            <span className="text-lg leading-none">+</span> {activeTab === 'chat' ? 'New Session' : 'New Simulation'}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1">
          {activeTab === 'chat' ? (
            <>
              <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider px-3 py-2 mt-2">Recent Chat Sessions</div>
              {sessions.length === 0 ? (
                <div className="px-3 py-4 text-xs text-slate-400 text-center">No chat sessions yet.</div>
              ) : (
                sessions.map(session => (
                  <button key={session.id} onClick={() => loadSession(session.id)} className={`w-full text-left px-3 py-3 rounded-lg text-sm transition border ${sessionId === session.id ? 'bg-white border-indigo-200 text-indigo-700 shadow-sm' : 'border-transparent text-slate-600 hover:bg-slate-100'}`}>
                    <div className="truncate font-medium">{session.title}</div>
                    <div className="text-[10px] text-slate-400 mt-1">{new Date(session.updated_at).toLocaleDateString()}</div>
                  </button>
                ))
              )}
            </>
          ) : (
            <>
              <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider px-3 py-2 mt-2">Recent Simulations</div>
              {pastSimulations.length === 0 ? (
                <div className="px-3 py-4 text-xs text-slate-400 text-center">No simulations yet.</div>
              ) : (
                pastSimulations.map((sim) => (
                  <button
                    key={sim.id}
                    onClick={() => loadSingleSimulation(sim.id)}
                    className={`w-full text-left px-3 py-3 rounded-lg text-sm transition border ${simResult?.id === sim.id ? 'bg-white border-indigo-200 text-indigo-700 shadow-sm' : 'border-transparent text-slate-600 hover:bg-slate-100'}`}
                  >
                    <div className="flex justify-between items-center mb-1">
                      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${sim.validation_score > 70 ? 'bg-emerald-100 text-emerald-700' : sim.validation_score > 40 ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'}`}>
                        {sim.validation_score}
                      </span>
                      <span className="text-[10px] text-slate-400">{new Date(sim.created_at).toLocaleDateString()}</span>
                    </div>
                    <div className="truncate font-medium text-xs">{sim.product_description || 'Untitled Simulation'}</div>
                  </button>
                ))
              )}
            </>
          )}
        </div>
      </aside>

      {/* 🔥 MAIN CONTENT */}
      <div className="flex-1 flex flex-col min-w-0 bg-white">
        {/* 🔥 HEADER: mobile-optimized — no clipped Export */}
        <div className="h-16 border-b border-slate-200 flex items-center justify-between px-3 md:px-6 bg-white sticky top-0 z-20 print:hidden">
          <div className="flex items-center gap-2 md:gap-4 min-w-0">
 <button onClick={() => setMobileSidebarOpen(true)} className="lg:hidden flex items-center gap-1.5 px-2 py-1.5 -ml-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition flex-shrink-0">
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
  <span className="text-[11px] font-bold uppercase tracking-wide">Sessions</span>
</button>
            <h1 className="hidden md:block text-lg font-bold text-slate-900 whitespace-nowrap">ProductIntel</h1>
            <div className="flex bg-slate-100 p-1 rounded-lg flex-shrink-0">
              <button onClick={() => setActiveTab('chat')} className={`px-3 py-1.5 text-xs font-bold rounded-md transition whitespace-nowrap ${activeTab === 'chat' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
                💬 <span className="hidden sm:inline">AI Strategist</span><span className="sm:hidden">AI</span>
              </button>
              <button onClick={() => setActiveTab('simulator')} className={`px-3 py-1.5 text-xs font-bold rounded-md transition whitespace-nowrap ${activeTab === 'simulator' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
                🧪 <span className="hidden sm:inline">Market Simulator</span><span className="sm:hidden">Sim</span>
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2 md:gap-3 flex-shrink-0">
            <button
              onClick={() => setShowCreditsModal(true)}
              className={`px-2 md:px-3 py-1.5 rounded-full text-xs font-bold border transition hover:scale-105 cursor-pointer whitespace-nowrap ${credits > 10 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-700 border-red-200'}`}
            >
              ⚡ {credits}
            </button>
            {activeTab === 'chat' && (
              <>
                <button onClick={() => fileInputRef.current?.click()} className="hidden sm:block px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition">📁 Upload</button>
                <button onClick={handleExport} className="px-3 py-1.5 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition whitespace-nowrap">📄 <span className="hidden sm:inline">Export</span></button>
              </>
            )}
          </div>
        </div>

        {activeTab === 'chat' && (
          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6">
              {messages.length === 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-8 max-w-4xl mx-auto">
                  {SUGGESTED_ACTIONS.map((action, i) => (
                    <button key={i} onClick={() => sendMessage(action)} className="text-left p-4 md:p-5 bg-white border border-slate-200 rounded-xl hover:border-indigo-300 hover:shadow-md transition group">
                      <span className="text-sm font-medium text-slate-700 group-hover:text-indigo-700">{action}</span>
                    </button>
                  ))}
                </div>
              )}
              {messages.map((msg, i) => (
                <div key={msg.id || i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[90%] md:max-w-[85%] rounded-2xl p-4 sm:p-6 shadow-sm border ${msg.role === 'user' ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-slate-200 text-slate-800'}`}>
                    {msg.role === 'assistant' ? (
                      <div className="prose prose-slate max-w-none prose-sm">
                        <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>{msg.content || (loading && i === messages.length - 1 ? 'Thinking...' : '')}</ReactMarkdown>
                      </div>
                    ) : (<div className="whitespace-pre-wrap text-sm sm:text-base leading-relaxed font-medium">{msg.content}</div>)}
                  </div>
                </div>
              ))}
              {loading && messages[messages.length - 1]?.role === 'user' && (
                <div className="flex justify-start"><div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm"><div className="flex gap-1.5"><div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce"></div><div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce delay-75"></div><div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce delay-150"></div></div></div></div>
              )}
              <div ref={messagesEndRef} />
            </div>
            <div className="p-4 md:p-6 border-t border-slate-200 bg-white">
              <div className="max-w-4xl mx-auto relative bg-white border border-slate-200 rounded-xl p-2 focus-within:border-indigo-500 focus-within:ring-1 focus-within:ring-indigo-500 transition-shadow shadow-sm">
                {aiStatus && (
                  <div className="absolute -top-10 left-0 right-0 flex justify-center pointer-events-none">
                    <div className="bg-indigo-50 text-indigo-700 text-xs font-medium px-4 py-1.5 rounded-full border border-indigo-200 flex items-center gap-2 shadow-sm">
                      <div className="w-2 h-2 bg-indigo-500 rounded-full animate-pulse"></div>
                      <span>{aiStatus}</span>
                    </div>
                  </div>
                )}
                <textarea value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }}} placeholder="Ask about markets, competitors, websites..." disabled={loading} rows={1} className="w-full pl-4 pr-14 py-3 bg-transparent focus:outline-none resize-none text-sm disabled:opacity-50 text-slate-900 placeholder-slate-400" style={{ minHeight: '52px', maxHeight: '150px' }} />
                <button onClick={() => sendMessage()} disabled={loading || !input.trim()} className="absolute right-3 bottom-3 p-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition disabled:opacity-50"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" /></svg></button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'simulator' && (
          <div className="flex-1 overflow-y-auto p-4 md:p-8 bg-slate-50">
            <div className="max-w-6xl mx-auto space-y-6 md:space-y-8">
              <div className="bg-white p-4 md:p-6 rounded-2xl shadow-sm border border-slate-200">
                <h2 className="text-lg md:text-xl font-bold text-slate-900 mb-2">🧪 Launch 1,000 AI Customers <span className="text-xs font-normal text-slate-400 ml-2">(Costs 10 Credits)</span></h2>
                <p className="text-sm text-slate-500 mb-6">We automatically extract your product info. No writing required.</p>

                <div className="flex gap-2 mb-4 bg-slate-100 p-1 rounded-lg w-fit flex-wrap">
                  <button onClick={() => setSimMode('url')} className={`px-3 md:px-4 py-2 text-xs font-bold rounded-md transition ${simMode === 'url' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>🌐 Scrape URL</button>
                  <button onClick={() => setSimMode('connected')} className={`px-3 md:px-4 py-2 text-xs font-bold rounded-md transition ${simMode === 'connected' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>⚡ Connected Product</button>
                  <button onClick={() => setSimMode('manual')} className={`px-3 md:px-4 py-2 text-xs font-bold rounded-md transition ${simMode === 'manual' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>📝 Paste Description</button>
                </div>

                {simMode === 'url' && (
                  <input type="text" value={simUrl} onChange={(e) => setSimUrl(e.target.value)} placeholder="https://your-landing-page.com" className="w-full p-4 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 text-sm" />
                )}
                {simMode === 'connected' && (
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
                    <div className="text-xs font-bold text-slate-500 uppercase mb-1">Connected Product URL</div>
                    <div className="text-sm text-slate-800 font-medium break-all">{connectedUrl || 'No product connected. Go to Overview to connect one.'}</div>
                  </div>
                )}
                {simMode === 'manual' && (
                  <textarea value={simInput} onChange={(e) => setSimInput(e.target.value)} placeholder="Describe your product manually..." className="w-full p-4 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 text-sm" style={{ minHeight: '120px', height: '120px', resize: 'vertical' }} />
                )}

                <button onClick={runSimulation} disabled={simLoading || (simMode === 'url' && !simUrl) || (simMode === 'connected' && !connectedUrl) || (simMode === 'manual' && !simInput) || credits < 10} className="mt-4 px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition disabled:opacity-50 flex items-center gap-2 w-full md:w-auto justify-center">
                  {simLoading ? `Simulating... ${simProgress}%` : '🚀 Launch Simulation'}
                </button>
              </div>

              {simLoading && (
                <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
                  <div className="flex justify-between text-xs font-bold text-slate-500 mb-2 uppercase"><span>Processing Segments</span><span>{simProgress}%</span></div>
                  <div className="w-full bg-slate-100 rounded-full h-2.5"><div className="bg-indigo-600 h-2.5 rounded-full transition-all duration-500" style={{ width: `${simProgress}%` }}></div></div>
                </div>
              )}

              {pastSimulations.length > 0 && !simLoading && !simResult && (
                <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
                  <h3 className="text-lg font-bold text-slate-900 mb-4">🕒 Recent Simulations</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {pastSimulations.map((sim) => (
                      <button
                        key={sim.id}
                        onClick={() => loadSingleSimulation(sim.id)}
                        className="text-left p-4 bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 rounded-xl transition group"
                      >
                        <div className="flex justify-between items-start mb-2">
                          <span className={`text-xs font-bold px-2 py-1 rounded-full ${sim.validation_score > 70 ? 'bg-emerald-100 text-emerald-700' : sim.validation_score > 40 ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'}`}>
                            {sim.validation_score}/100
                          </span>
                          <span className="text-[10px] text-slate-400">{new Date(sim.created_at).toLocaleDateString()}</span>
                        </div>
                        <div className="text-sm font-bold text-slate-800 truncate mb-1">{sim.product_description || 'Untitled Simulation'}</div>
                        <div className="text-xs text-slate-500">Buy: {sim.buy_percentage}% • Pass: {sim.pass_percentage}%</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {simResult && simResult.status === 'completed' && (
                <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">

                  {isCached && cachedMessage && (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center gap-3">
                      <span className="text-2xl">⚡</span>
                      <div>
                        <div className="text-sm font-bold text-emerald-900">Zero-Cost Cache Hit</div>
                        <div className="text-xs text-emerald-700">{cachedMessage}</div>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
                    <div className="bg-white p-4 md:p-6 rounded-2xl shadow-sm border border-slate-200 text-center">
                      <div className="text-xs font-bold text-slate-400 uppercase mb-2">Validation Score <span className="text-[9px] text-slate-500 block">(Synthetic)</span></div>
                      <div className={`text-3xl md:text-4xl font-black ${simResult.validation_score > 70 ? 'text-emerald-500' : simResult.validation_score > 40 ? 'text-amber-500' : 'text-red-500'}`}>{simResult.validation_score}<span className="text-lg text-slate-400">/100</span></div>
                    </div>
                    <div className="bg-white p-4 md:p-6 rounded-2xl shadow-sm border border-slate-200 text-center">
                      <div className="text-xs font-bold text-slate-400 uppercase mb-2">Will Buy</div>
                      <div className="text-3xl md:text-4xl font-black text-emerald-600">{simResult.buy_percentage}%</div>
                    </div>
                    <div className="bg-white p-4 md:p-6 rounded-2xl shadow-sm border border-slate-200 text-center">
                      <div className="text-xs font-bold text-slate-400 uppercase mb-2">Maybe</div>
                      <div className="text-3xl md:text-4xl font-black text-amber-500">{simResult.maybe_percentage}%</div>
                    </div>
                    <div className="bg-white p-4 md:p-6 rounded-2xl shadow-sm border border-slate-200 text-center">
                      <div className="text-xs font-bold text-slate-400 uppercase mb-2">Will Pass</div>
                      <div className="text-3xl md:text-4xl font-black text-red-500">{simResult.pass_percentage}%</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-6">
                    <div className="bg-white p-4 md:p-6 rounded-2xl shadow-sm border border-slate-200">
                      <h3 className="text-base md:text-lg font-bold text-slate-900 mb-4">🥧 Market Sentiment</h3>
                      <div className="h-48 md:h-64">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie data={pieData} cx="50%" cy="50%" innerRadius={60} outerRadius={90} paddingAngle={5} dataKey="value">
                              {pieData.map((entry, index) => (
                                <Cell key={`cell-${index}`} fill={entry.color} />
                              ))}
                            </Pie>
                            <Tooltip />
                            <Legend verticalAlign="bottom" height={36} />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div className="bg-white p-4 md:p-6 rounded-2xl shadow-sm border border-slate-200">
                      <h3 className="text-base md:text-lg font-bold text-slate-900 mb-4">📊 Purchase Confidence by Tribe</h3>
                      <div className="h-48 md:h-64">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={barData} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                            <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                            <YAxis domain={[0, 10]} tick={{ fontSize: 10 }} />
                            <Tooltip />
                            <Bar dataKey="confidence" fill="#6366f1" radius={[4, 4, 0, 0]} name="Confidence (1-10)" />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  </div>

                  <div className="bg-white p-4 md:p-6 rounded-2xl shadow-sm border border-slate-200">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-base md:text-lg font-bold text-slate-900">🧠 Psychological Friction Heatmap</h3>
                      <span className="text-xs text-slate-500">Across all 10 customer tribes</span>
                    </div>
                    <div className="space-y-4">
                      <div>
                        <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1.5">
                          <span>💰 Price Sensitivity</span>
                          <span className={avgMetrics.price >= 7 ? 'text-red-600' : avgMetrics.price >= 4 ? 'text-amber-600' : 'text-emerald-600'}>{avgMetrics.price}/10 — {avgMetrics.price >= 7 ? 'CRITICAL' : avgMetrics.price >= 4 ? 'MODERATE' : 'LOW'}</span>
                        </div>
                        <div className="w-full bg-slate-100 rounded-full h-2.5">
                          <div className={`h-2.5 rounded-full transition-all ${getMetricColor(avgMetrics.price)}`} style={{ width: `${avgMetrics.price * 10}%` }}></div>
                        </div>
                      </div>
                      <div>
                        <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1.5">
                          <span>🛡️ Trust Deficit</span>
                          <span className={avgMetrics.trust >= 7 ? 'text-red-600' : avgMetrics.trust >= 4 ? 'text-amber-600' : 'text-emerald-600'}>{avgMetrics.trust}/10 — {avgMetrics.trust >= 7 ? 'CRITICAL' : avgMetrics.trust >= 4 ? 'MODERATE' : 'LOW'}</span>
                        </div>
                        <div className="w-full bg-slate-100 rounded-full h-2.5">
                          <div className={`h-2.5 rounded-full transition-all ${getMetricColor(avgMetrics.trust)}`} style={{ width: `${avgMetrics.trust * 10}%` }}></div>
                        </div>
                      </div>
                      <div>
                        <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1.5">
                          <span>🎯 Purchase Confidence</span>
                          <span className={avgMetrics.confidence >= 7 ? 'text-emerald-600' : avgMetrics.confidence >= 4 ? 'text-amber-600' : 'text-red-600'}>{avgMetrics.confidence}/10 — {avgMetrics.confidence >= 7 ? 'STRONG' : avgMetrics.confidence >= 4 ? 'UNCERTAIN' : 'WEAK'}</span>
                        </div>
                        <div className="w-full bg-slate-100 rounded-full h-2.5">
                          <div className={`h-2.5 rounded-full transition-all ${getMetricColor(avgMetrics.confidence, true)}`} style={{ width: `${avgMetrics.confidence * 10}%` }}></div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="bg-white p-4 md:p-6 rounded-2xl shadow-sm border border-slate-200">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-base md:text-lg font-bold text-slate-900">💣 Churn Triggers</h3>
                      <span className="text-xs text-slate-500">What makes each tribe cancel immediately</span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {simResult.segment_results.map((seg, i) => (
                        <div key={i} className="p-3 bg-red-50 border border-red-100 rounded-lg">
                          <div className="text-xs font-bold text-red-900 mb-1">{seg.tribe}</div>
                          <div className="text-xs text-red-700 leading-snug">{seg.churn_trigger || seg.objection || 'No trigger identified'}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-white p-4 md:p-6 rounded-2xl shadow-sm border border-red-200">
                      <h3 className="text-base md:text-lg font-bold text-red-900 mb-1">🔴 Hostile Segments</h3>
                      <p className="text-xs text-red-600 mb-4">Actively skeptical — looking for reasons to say NO</p>
                      {hostileSegments.length === 0 ? <p className="text-xs text-slate-500">No hostile segments in this run.</p> : (
                        <div className="space-y-3">
                          {hostileSegments.map((seg, i) => (
                            <div key={i} className="p-3 bg-red-50 border border-red-100 rounded-lg">
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-xs font-bold text-red-900">{seg.tribe}</span>
                                <span className="text-[10px] font-bold text-red-700 bg-red-200 px-2 py-0.5 rounded-full">Skepticism: {seg.skepticism || 8}/10</span>
                              </div>
                              <div className="text-[11px] text-red-800 font-semibold mb-1">Verdict: {seg.will_buy?.toUpperCase()}</div>
                              <div className="text-xs text-red-700">{seg.reason}</div>
                              <div className="text-[11px] text-red-600 mt-1.5 italic">⚠️ {seg.objection}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="bg-white p-4 md:p-6 rounded-2xl shadow-sm border border-emerald-200">
                      <h3 className="text-base md:text-lg font-bold text-emerald-900 mb-1">🟢 Friendly Segments</h3>
                      <p className="text-xs text-emerald-600 mb-4">Open-minded — evaluating fairly</p>
                      {friendlySegments.length === 0 ? <p className="text-xs text-slate-500">No friendly segments in this run.</p> : (
                        <div className="space-y-3">
                          {friendlySegments.map((seg, i) => (
                            <div key={i} className="p-3 bg-emerald-50 border border-emerald-100 rounded-lg">
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-xs font-bold text-emerald-900">{seg.tribe}</span>
                                <span className="text-[10px] font-bold text-emerald-700 bg-emerald-200 px-2 py-0.5 rounded-full">Skepticism: {seg.skepticism || 5}/10</span>
                              </div>
                              <div className="text-[11px] text-emerald-800 font-semibold mb-1">Verdict: {seg.will_buy?.toUpperCase()}</div>
                              <div className="text-xs text-emerald-700">{seg.reason}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
                    <span className="text-2xl">⚠️</span>
                    <div>
                      <div className="text-xs font-bold text-amber-900 uppercase tracking-wider mb-1">AI Simulation Notice</div>
                      <div className="text-xs text-amber-800 leading-relaxed">
                        The validation scores, buy/pass percentages, and persona insights above are generated by <strong>synthetic AI personas</strong> based on psychological modeling. They represent projected behavioral trends and friction points — <strong>not actual human market demand, verified sales data, or financial guarantees.</strong> Use these results as directional signals, not as proof of product-market fit.
                      </div>
                    </div>
                  </div>

                  <div className="bg-white p-4 md:p-8 rounded-2xl shadow-sm border border-slate-200">
                    <div className="flex items-center gap-2 mb-4">
                      <h3 className="text-base md:text-lg font-bold text-slate-900">📊 Adversarial VC Intelligence Report</h3>
                      <span className="text-[10px] font-bold text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-full uppercase">AI-Generated · Ruthless Mode</span>
                    </div>
                    <div className="prose prose-slate max-w-none"><ReactMarkdown components={markdownComponents}>{simResult.final_report}</ReactMarkdown></div>
                  </div>

                  <div className="flex justify-center pt-4">
                    <button onClick={() => { setSimResult(null); setIsCached(false); setCachedMessage(''); }} className="px-6 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition">
                      ← Back to History
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {showPaywall && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 md:p-8 text-center relative animate-in zoom-in-95 duration-200">
            <button onClick={() => setShowPaywall(false)} className="absolute top-4 right-4 text-slate-400 hover:text-slate-600">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
            <div className="w-16 h-16 bg-indigo-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <span className="text-3xl">🔒</span>
            </div>
            <h2 className="text-2xl font-bold text-slate-900 mb-2">Intelligence Limit Reached</h2>
            <p className="text-slate-600 mb-6">You've used all your free credits. Upgrade to Pro to unlock unlimited market research, or earn more credits by inviting your team.</p>
            <div className="space-y-3">
              <button className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition shadow-lg shadow-indigo-200">Upgrade to Pro ($19/mo)</button>
              <button onClick={() => setShowPaywall(false)} className="w-full py-3 bg-white border border-slate-200 text-slate-700 font-medium rounded-xl hover:bg-slate-50 transition">Maybe Later</button>
            </div>
          </div>
        </div>
      )}

      {showCreditsModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 md:p-8 relative animate-in zoom-in-95 duration-200">
            <button onClick={() => setShowCreditsModal(false)} className="absolute top-4 right-4 text-slate-400 hover:text-slate-600">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
            <div className="text-center mb-6">
              <div className="w-16 h-16 bg-indigo-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <span className="text-3xl">⚡</span>
              </div>
              <h2 className="text-2xl font-bold text-slate-900">Your Credits</h2>
              <p className="text-slate-500 text-sm">Manage your intelligence budget</p>
            </div>
            <div className="bg-slate-50 rounded-xl p-4 mb-6 text-center border border-slate-100">
              <div className="text-xs font-bold text-slate-400 uppercase mb-1">Available Balance</div>
              <div className={`text-4xl font-black ${credits > 10 ? 'text-emerald-600' : 'text-red-600'}`}>{credits}</div>
              <div className="text-xs text-slate-500 mt-1">{credits > 10 ? 'You have plenty of credits!' : 'Running low. Top up soon.'}</div>
            </div>
            <div className="space-y-3 mb-6">
              <div className="flex items-center justify-between text-sm p-3 bg-white border border-slate-200 rounded-lg">
                <span className="text-slate-700">💬 AI Chat Message</span>
                <span className="font-bold text-slate-900">1 Credit</span>
              </div>
              <div className="flex items-center justify-between text-sm p-3 bg-white border border-slate-200 rounded-lg">
                <span className="text-slate-700">🧪 1,000 AI Customers Sim</span>
                <span className="font-bold text-slate-900">10 Credits</span>
              </div>
            </div>
            <button className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition shadow-lg shadow-indigo-200 mb-3">Upgrade to Pro ($19/mo) - Get 100 Credits</button>
            <button onClick={() => setShowCreditsModal(false)} className="w-full py-2 text-sm text-slate-500 hover:text-slate-700 transition">Close</button>
          </div>
        </div>
      )}

      {isExporting && (
        <div className="fixed inset-0 z-50 bg-slate-100 overflow-y-auto">
          <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-4 md:px-8 py-4 flex items-center justify-between shadow-sm no-print">
            <div>
              <h2 className="text-base md:text-lg font-bold text-slate-900">Export Intelligence Report</h2>
              <p className="text-xs text-slate-500">Preview your document before saving as PDF</p>
            </div>
            <div className="flex gap-2 md:gap-3">
              <button onClick={() => setIsExporting(false)} className="px-3 md:px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition">Close</button>
              <button onClick={handlePrint} className="px-3 md:px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition flex items-center gap-2 shadow-sm">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
                <span className="hidden sm:inline">Download PDF</span>
              </button>
            </div>
          </div>
          <div id="printable-report" className="max-w-4xl mx-auto bg-white min-h-[297mm] my-4 md:my-8 p-6 md:p-12 shadow-lg print:shadow-none print:my-0 print:p-8">
            <div className="border-b-2 border-indigo-600 pb-6 mb-10">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-indigo-600 rounded-lg flex items-center justify-center text-white font-bold text-lg">PI</div>
                  <div>
                    <h1 className="text-2xl font-bold text-slate-900">ProductIntel</h1>
                    <p className="text-xs text-slate-500 uppercase tracking-wider">Business Intelligence Report</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-sm font-medium text-slate-900">{new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
                  <p className="text-xs text-slate-500 mt-1">Generated by AI Strategist</p>
                </div>
              </div>
              <div className="mt-6">
                <h2 className="text-3xl font-bold text-slate-900 mb-2">{simResult ? `Market Simulation: ${simResult.product_description || 'Untitled'}` : (sessions.find(s => s.id === sessionId)?.title || 'Intelligence Analysis Session')}</h2>
                <p className="text-sm text-slate-600">{simResult ? 'Comprehensive 10-tribe synthetic customer simulation and validation analysis.' : 'Comprehensive analysis covering market research, competitor intelligence, and strategic recommendations.'}</p>
              </div>
            </div>

            {simResult && (
              <div className="mb-12 break-inside-avoid">
                <h3 className="text-xl font-bold text-slate-900 mb-6 border-b border-slate-200 pb-2">📊 Simulation Results</h3>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4 mb-8">
                  <div className="p-4 bg-slate-50 rounded-lg text-center border border-slate-200">
                    <div className="text-xs text-slate-500 uppercase font-bold">Validation</div>
                    <div className="text-2xl font-black text-indigo-600">{simResult.validation_score}/100</div>
                  </div>
                  <div className="p-4 bg-slate-50 rounded-lg text-center border border-slate-200">
                    <div className="text-xs text-slate-500 uppercase font-bold">Will Buy</div>
                    <div className="text-2xl font-black text-emerald-600">{simResult.buy_percentage}%</div>
                  </div>
                  <div className="p-4 bg-slate-50 rounded-lg text-center border border-slate-200">
                    <div className="text-xs text-slate-500 uppercase font-bold">Maybe</div>
                    <div className="text-2xl font-black text-amber-500">{simResult.maybe_percentage}%</div>
                  </div>
                  <div className="p-4 bg-slate-50 rounded-lg text-center border border-slate-200">
                    <div className="text-xs text-slate-500 uppercase font-bold">Will Pass</div>
                    <div className="text-2xl font-black text-red-500">{simResult.pass_percentage}%</div>
                  </div>
                </div>

                <div className="mb-8">
                  <h4 className="text-lg font-bold text-slate-800 mb-3">📝 Adversarial VC Report</h4>
                  <div className="prose prose-slate max-w-none text-sm">
                    <ReactMarkdown components={markdownComponents}>{simResult.final_report}</ReactMarkdown>
                  </div>
                </div>

                <div className="bg-amber-50 border border-amber-200 p-4 rounded-lg text-xs text-amber-800">
                  <strong>⚠️ AI Simulation Notice:</strong> These results are generated by synthetic AI personas based on psychological modeling. They represent projected behavioral trends — not actual human market demand or financial guarantees.
                </div>
              </div>
            )}

            <div className="space-y-8">
              {messages.map((msg, i) => (
                <div key={i} className="break-inside-avoid">
                  {msg.role === 'user' ? (
                    <div className="mb-6">
                      <div className="flex items-center gap-2 mb-2">
                        <div className="w-6 h-6 rounded-full bg-slate-200 flex items-center justify-center text-xs font-bold text-slate-600">U</div>
                        <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">User Query</h3>
                      </div>
                      <p className="text-slate-700 pl-8 font-medium">{msg.content.replace(/\[Uploaded:.*?\]\n?/, '')}</p>
                    </div>
                  ) : (
                    <div className="mb-8">
                      <div className="flex items-center gap-2 mb-4">
                        <div className="w-6 h-6 rounded-full bg-indigo-600 flex items-center justify-center text-xs font-bold text-white">AI</div>
                        <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">Strategic Analysis</h3>
                        {msg.metadata?.isLive && (<span className="ml-2 px-2 py-0.5 bg-emerald-100 text-emerald-700 text-[10px] font-bold uppercase rounded-full border border-emerald-200">Live Data Included</span>)}
                      </div>
                      <div className="pl-8"><ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>{msg.content}</ReactMarkdown></div>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="mt-16 pt-6 border-t border-slate-200 text-center">
              <p className="text-xs text-slate-400">© {new Date().getFullYear()} ProductIntel. Confidential Business Intelligence.</p>
              <p className="text-[10px] text-slate-300 mt-1">This report was generated using AI analysis. Verify critical data points before making financial decisions.</p>
            </div>
          </div>
        </div>
      )}

      <style jsx global>{`
        @media print {
          body * { visibility: hidden; }
          #printable-report, #printable-report * { visibility: visible; }
          #printable-report { 
            position: absolute; 
            left: 0; 
            top: 0; 
            width: 100%; 
            margin: 0; 
            padding: 40px; 
            box-shadow: none; 
            background: white;
          }
          .no-print { display: none !important; }
          @page { 
            size: A4; 
            margin: 1cm; 
          }
          .recharts-wrapper { font-size: 10px; }
        }
      `}</style>
    </div>
  );
}