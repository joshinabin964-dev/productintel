'use client';
import { useState, useRef, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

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
  validation_score: number; buy_percentage: number; pass_percentage: number;
  maybe_percentage: number; segment_results: any[]; final_report: string; status: string; progress: number;
}

export default function AIMarketStrategist() {
  // --- CHAT STATE ---
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [attachedFile, setAttachedFile] = useState<{ name: string; content: string } | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  
  // --- SIMULATOR STATE ---
  const [activeTab, setActiveTab] = useState<'chat' | 'simulator'>('chat');
  const [simInput, setSimInput] = useState('');
  const [simLoading, setSimLoading] = useState(false);
  const [simResult, setSimResult] = useState<SimResult | null>(null);
  const [simProgress, setSimProgress] = useState(0);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);
  useEffect(() => { loadSessions(); }, []);

  // --- CHAT LOGIC ---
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
      if (data.messages) { setMessages(data.messages); setSessionId(id); }
    } catch (e) { console.error(e); }
  };

  const startNewSession = () => { setMessages([]); setSessionId(null); setInput(''); setAttachedFile(null); };

  const sendMessage = async (text?: string) => {
    const msgText = text || input;
    if (!msgText.trim() || loading) return;
    const userMsg: Message = { role: 'user', content: attachedFile ? `[Uploaded: ${attachedFile.name}]\n${msgText}` : msgText, metadata: { fileName: attachedFile?.name } };
    setMessages(prev => [...prev, userMsg]);
    setInput(''); setLoading(true); setAttachedFile(null);
    const streamingMsgId = `streaming-${Date.now()}`;
    setMessages(prev => [...prev, { id: streamingMsgId, role: 'assistant', content: '', metadata: {} }]);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }
    try {
      const res = await fetch('/api/ai-strategist', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-user-id': user.id },
        body: JSON.stringify({ message: msgText, history: messages, sessionId, fileContent: attachedFile?.content, fileName: attachedFile?.name })
      });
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
              if (parsed.token) { accumulatedContent += parsed.token; setMessages(prev => prev.map(msg => msg.id === streamingMsgId ? { ...msg, content: accumulatedContent } : msg)); }
              else if (parsed.done) {
                setMessages(prev => prev.map(msg => msg.id === streamingMsgId ? { ...msg, content: accumulatedContent, metadata: { isLive: parsed.usedLiveScan, intent: parsed.intent } } : msg));
                setSessionId(parsed.sessionId); if (!sessionId) loadSessions();
              }
            } catch (e) {}
          }
        }
      }
    } catch (err: any) { setMessages(prev => prev.map(msg => msg.id === streamingMsgId ? { ...msg, content: `⚠️ Error: ${err.message}` } : msg)); }
    finally { setLoading(false); }
  };

  // --- SIMULATOR LOGIC ---
  const runSimulation = async () => {
    if (!simInput.trim() || simLoading) return;
    setSimLoading(true); setSimResult(null); setSimProgress(0);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    try {
      // Start Simulation
      const res = await fetch('/api/simulator', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-user-id': user.id },
        body: JSON.stringify({ productDescription: simInput })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      
      const simId = data.simulationId;

      // Poll for progress
      const poll = setInterval(async () => {
        const pollRes = await fetch(`/api/simulator?id=${simId}`, { headers: { 'x-user-id': user.id } });
        const pollData = await pollRes.json();
        setSimProgress(pollData.progress);
        
        if (pollData.status === 'completed') {
          clearInterval(poll);
          setSimResult(pollData);
          setSimLoading(false);
        }
      }, 2000); // Check every 2 seconds

    } catch (err: any) { alert(err.message); setSimLoading(false); }
  };

  // --- MARKDOWN COMPONENTS ---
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

  return (
    <div className="flex h-[calc(100vh-80px)] bg-white">
      <input type="file" ref={fileInputRef} onChange={(e) => { const f = e.target.files?.[0]; if(f) { const r = new FileReader(); r.onload = (ev) => setAttachedFile({name: f.name, content: ev.target?.result as string}); r.readAsText(f); }}} className="hidden" accept=".csv,.txt,.json,.md" />

      {/* Sidebar */}
      <div className="w-72 border-r border-slate-200 bg-slate-50 flex flex-col shrink-0">
        <div className="p-4 border-b border-slate-200 bg-white">
          <button onClick={startNewSession} className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium transition flex items-center justify-center gap-2 shadow-sm">
            <span className="text-lg leading-none">+</span> New Session
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-3 space-y-1">
          <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider px-3 py-2 mt-2">Recent Sessions</div>
          {sessions.map(session => (
            <button key={session.id} onClick={() => loadSession(session.id)} className={`w-full text-left px-3 py-3 rounded-lg text-sm transition border ${sessionId === session.id ? 'bg-white border-indigo-200 text-indigo-700 shadow-sm' : 'border-transparent text-slate-600 hover:bg-slate-100'}`}>
              <div className="truncate font-medium">{session.title}</div>
              <div className="text-[10px] text-slate-400 mt-1">{new Date(session.updated_at).toLocaleDateString()}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Main Area */}
      <div className="flex-1 flex flex-col min-w-0 bg-white">
        {/* Header with Toggle */}
        <div className="h-16 border-b border-slate-200 flex items-center justify-between px-6 bg-white sticky top-0 z-10">
          <div className="flex items-center gap-4">
            <h1 className="text-lg font-bold text-slate-900">ProductIntel</h1>
            <div className="flex bg-slate-100 p-1 rounded-lg">
              <button onClick={() => setActiveTab('chat')} className={`px-4 py-1.5 text-xs font-bold rounded-md transition ${activeTab === 'chat' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>💬 AI Strategist</button>
              <button onClick={() => setActiveTab('simulator')} className={`px-4 py-1.5 text-xs font-bold rounded-md transition ${activeTab === 'simulator' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>🧪 Market Simulator</button>
            </div>
          </div>
          {activeTab === 'chat' && (
            <div className="flex gap-2">
              <button onClick={() => fileInputRef.current?.click()} className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition">📁 Upload</button>
              <button onClick={() => setIsExporting(true)} className="px-3 py-1.5 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition">📄 Export</button>
            </div>
          )}
        </div>

        {/* --- CHAT VIEW --- */}
        {activeTab === 'chat' && (
          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {messages.length === 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-8 max-w-4xl mx-auto">
                  {SUGGESTED_ACTIONS.map((action, i) => (
                    <button key={i} onClick={() => sendMessage(action)} className="text-left p-5 bg-white border border-slate-200 rounded-xl hover:border-indigo-300 hover:shadow-md transition group">
                      <span className="text-sm font-medium text-slate-700 group-hover:text-indigo-700">{action}</span>
                    </button>
                  ))}
                </div>
              )}
              {messages.map((msg, i) => (
                <div key={msg.id || i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[85%] rounded-2xl p-5 sm:p-6 shadow-sm border ${msg.role === 'user' ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-slate-200 text-slate-800'}`}>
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
            <div className="p-6 border-t border-slate-200 bg-white">
              <div className="max-w-4xl mx-auto relative bg-white border border-slate-200 rounded-xl p-2 focus-within:border-indigo-500 focus-within:ring-1 focus-within:ring-indigo-500 transition-shadow shadow-sm">
                <textarea value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }}} placeholder="Ask about markets, competitors, websites..." disabled={loading} rows={1} className="w-full pl-4 pr-14 py-3 bg-transparent focus:outline-none resize-none text-sm disabled:opacity-50 text-slate-900 placeholder-slate-400" style={{ minHeight: '52px', maxHeight: '150px' }} />
                <button onClick={() => sendMessage()} disabled={loading || !input.trim()} className="absolute right-3 bottom-3 p-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition disabled:opacity-50"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" /></svg></button>
              </div>
            </div>
          </div>
        )}

        {/* --- SIMULATOR VIEW --- */}
        {activeTab === 'simulator' && (
          <div className="flex-1 overflow-y-auto p-8 bg-slate-50">
            <div className="max-w-4xl mx-auto space-y-8">
              {/* Input Section */}
              <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
                <h2 className="text-xl font-bold text-slate-900 mb-2">🧪 Launch 1,000 AI Customers</h2>
                <p className="text-sm text-slate-500 mb-4">Describe your product, idea, or paste your landing page copy. Our engine will simulate 10 distinct market segments to predict your success.</p>
                <textarea value={simInput} onChange={(e) => setSimInput(e.target.value)} placeholder="e.g. A subscription box for eco-friendly pet toys..." className="w-full p-4 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 text-sm min-h-[120px]" />
                <button onClick={runSimulation} disabled={simLoading || !simInput.trim()} className="mt-4 px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition disabled:opacity-50 flex items-center gap-2">
                  {simLoading ? `Simulating... ${simProgress}%` : '🚀 Launch Simulation'}
                </button>
              </div>

              {/* Progress Bar */}
              {simLoading && (
                <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
                  <div className="flex justify-between text-xs font-bold text-slate-500 mb-2 uppercase"><span>Processing Segments</span><span>{simProgress}%</span></div>
                  <div className="w-full bg-slate-100 rounded-full h-2.5"><div className="bg-indigo-600 h-2.5 rounded-full transition-all duration-500" style={{ width: `${simProgress}%` }}></div></div>
                  <p className="text-xs text-slate-400 mt-3">Analyzing 10 distinct customer tribes... This takes about 30 seconds.</p>
                </div>
              )}

              {/* Results Dashboard */}
              {simResult && simResult.status === 'completed' && (
                <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
                  {/* Score Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 text-center">
                      <div className="text-xs font-bold text-slate-400 uppercase mb-2">Validation Score</div>
                      <div className={`text-4xl font-black ${simResult.validation_score > 70 ? 'text-emerald-500' : simResult.validation_score > 40 ? 'text-amber-500' : 'text-red-500'}`}>{simResult.validation_score}/100</div>
                    </div>
                    <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 text-center">
                      <div className="text-xs font-bold text-slate-400 uppercase mb-2">Will Buy</div>
                      <div className="text-4xl font-black text-indigo-600">{simResult.buy_percentage}%</div>
                    </div>
                    <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 text-center">
                      <div className="text-xs font-bold text-slate-400 uppercase mb-2">Will Pass</div>
                      <div className="text-4xl font-black text-slate-400">{simResult.pass_percentage}%</div>
                    </div>
                  </div>

                  {/* Final Report */}
                  <div className="bg-white p-8 rounded-2xl shadow-sm border border-slate-200">
                    <h3 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">📊 Final Intelligence Report</h3>
                    <div className="prose prose-slate max-w-none">
                      <ReactMarkdown components={markdownComponents}>{simResult.final_report}</ReactMarkdown>
                    </div>
                  </div>

                  {/* Segment Breakdown */}
                  <div className="bg-white p-8 rounded-2xl shadow-sm border border-slate-200">
                    <h3 className="text-lg font-bold text-slate-900 mb-4">👥 Segment Breakdown</h3>
                    <div className="space-y-3">
                      {simResult.segment_results.map((seg, i) => (
                        <div key={i} className="flex items-start gap-4 p-4 bg-slate-50 rounded-xl border border-slate-100">
                          <div className={`w-2 h-2 mt-2 rounded-full shrink-0 ${seg.will_buy === 'yes' ? 'bg-emerald-500' : seg.will_buy === 'no' ? 'bg-red-500' : 'bg-amber-500'}`}></div>
                          <div className="flex-1">
                            <div className="font-bold text-sm text-slate-900">{seg.tribe}</div>
                            <div className="text-xs text-slate-600 mt-1"><span className="font-semibold">Verdict:</span> {seg.will_buy.toUpperCase()} — {seg.reason}</div>
                            {seg.objection && <div className="text-xs text-red-600 mt-1"><span className="font-semibold">Objection:</span> {seg.objection}</div>}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}