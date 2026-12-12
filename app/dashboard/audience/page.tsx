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
  
  // --- SIMULATOR STATE ---
  const [activeTab, setActiveTab] = useState<'chat' | 'simulator'>('chat');
  const [simMode, setSimMode] = useState<'url' | 'connected' | 'manual'>('url');
  const [simUrl, setSimUrl] = useState('');
  const [simInput, setSimInput] = useState('');
  const [connectedUrl, setConnectedUrl] = useState('');
  const [simLoading, setSimLoading] = useState(false);
  const [simResult, setSimResult] = useState<SimResult | null>(null);
  const [simProgress, setSimProgress] = useState(0);

  // 🔥 CREDIT & MODAL STATES
  const [credits, setCredits] = useState(0);
  const [showPaywall, setShowPaywall] = useState(false);
  const [showCreditsModal, setShowCreditsModal] = useState(false); // 🔥 NEW
  const [isExporting, setIsExporting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);
  useEffect(() => { 
    loadSessions(); 
    loadCredits(); 
    loadConnectedProduct();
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
      if (data.messages) { setMessages(data.messages); setSessionId(id); }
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

  const handleExport = () => { if (messages.length === 0) return; setIsExporting(true); };
  const handlePrint = () => { window.print(); };

  const sendMessage = async (text?: string) => {
    const msgText = text || input;
    if (!msgText.trim() || loading) return;
    if (credits <= 0) { setShowPaywall(true); return; }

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
      
      if (res.status === 402) { setShowPaywall(true); setLoading(false); return; }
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
                loadCredits();
              }
            } catch (e) {}
          }
        }
      }
    } catch (err: any) { setMessages(prev => prev.map(msg => msg.id === streamingMsgId ? { ...msg, content: `⚠️ Error: ${err.message}` } : msg)); }
    finally { setLoading(false); }
  };

  const runSimulation = async () => {
    if (simLoading) return;
    if (credits < 10) { setShowPaywall(true); return; }
    
    if (simMode === 'url' && !simUrl.trim()) return alert('Please enter a URL');
    if (simMode === 'connected' && !connectedUrl) return alert('No connected product found');
    if (simMode === 'manual' && !simInput.trim()) return alert('Please enter a description');

    setSimLoading(true); setSimResult(null); setSimProgress(0);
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
      
      const simId = data.simulationId;
      const poll = setInterval(async () => {
        const pollRes = await fetch(`/api/simulator?id=${simId}`, { headers: { 'x-user-id': user.id } });
        const pollData = await pollRes.json();
        setSimProgress(pollData.progress);
        if (pollData.status === 'completed') {
          clearInterval(poll); setSimResult(pollData); setSimLoading(false); loadCredits();
        }
      }, 2000);
    } catch (err: any) { alert(err.message); setSimLoading(false); }
  };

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
    <div className="flex h-[calc(100vh-80px)] bg-white relative">
      <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" accept=".csv,.txt,.json,.md" />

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
        {/* Header with Toggle & Credits */}
        <div className="h-16 border-b border-slate-200 flex items-center justify-between px-6 bg-white sticky top-0 z-10">
          <div className="flex items-center gap-4">
            <h1 className="text-lg font-bold text-slate-900">ProductIntel</h1>
            <div className="flex bg-slate-100 p-1 rounded-lg">
              <button onClick={() => setActiveTab('chat')} className={`px-4 py-1.5 text-xs font-bold rounded-md transition ${activeTab === 'chat' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>💬 AI Strategist</button>
              <button onClick={() => setActiveTab('simulator')} className={`px-4 py-1.5 text-xs font-bold rounded-md transition ${activeTab === 'simulator' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>🧪 Market Simulator</button>
            </div>
          </div>
          <div className="flex items-center gap-4">
            {/* 🔥 CLICKABLE CREDIT BADGE */}
            <button 
              onClick={() => setShowCreditsModal(true)} 
              className={`px-3 py-1.5 rounded-full text-xs font-bold border transition hover:scale-105 cursor-pointer ${credits > 10 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-700 border-red-200'}`}
            >
              ⚡ {credits} Credits
            </button>
            {activeTab === 'chat' && (
              <>
                <button onClick={() => fileInputRef.current?.click()} className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition">📁 Upload</button>
                <button onClick={handleExport} className="px-3 py-1.5 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition">📄 Export</button>
              </>
            )}
          </div>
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
              <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
                <h2 className="text-xl font-bold text-slate-900 mb-2">🧪 Launch 1,000 AI Customers <span className="text-xs font-normal text-slate-400 ml-2">(Costs 10 Credits)</span></h2>
                <p className="text-sm text-slate-500 mb-6">We automatically extract your product info. No writing required.</p>
                
                {/* Mode Tabs */}
                <div className="flex gap-2 mb-4 bg-slate-100 p-1 rounded-lg w-fit">
                  <button onClick={() => setSimMode('url')} className={`px-4 py-2 text-xs font-bold rounded-md transition ${simMode === 'url' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>🌐 Scrape URL</button>
                  <button onClick={() => setSimMode('connected')} className={`px-4 py-2 text-xs font-bold rounded-md transition ${simMode === 'connected' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>⚡ Connected Product</button>
                  <button onClick={() => setSimMode('manual')} className={`px-4 py-2 text-xs font-bold rounded-md transition ${simMode === 'manual' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>📝 Paste Description</button>
                </div>

                {/* Inputs based on mode */}
                {simMode === 'url' && (
                  <input 
                    type="text" 
                    value={simUrl} 
                    onChange={(e) => setSimUrl(e.target.value)} 
                    placeholder="https://your-landing-page.com" 
                    className="w-full p-4 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 text-sm"
                  />
                )}
                
                {simMode === 'connected' && (
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
                    <div className="text-xs font-bold text-slate-500 uppercase mb-1">Connected Product URL</div>
                    <div className="text-sm text-slate-800 font-medium break-all">{connectedUrl || 'No product connected. Go to Overview to connect one.'}</div>
                  </div>
                )}

                {simMode === 'manual' && (
                  <textarea 
                    value={simInput} 
                    onChange={(e) => setSimInput(e.target.value)} 
                    placeholder="Describe your product manually..." 
                    className="w-full p-4 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 text-sm"
                    style={{ minHeight: '120px', height: '120px', resize: 'vertical' }}
                  />
                )}

                <button 
                  onClick={runSimulation} 
                  disabled={simLoading || (simMode === 'url' && !simUrl) || (simMode === 'connected' && !connectedUrl) || (simMode === 'manual' && !simInput) || credits < 10} 
                  className="mt-4 px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition disabled:opacity-50 flex items-center gap-2"
                >
                  {simLoading ? `Simulating... ${simProgress}%` : '🚀 Launch Simulation'}
                </button>
              </div>

              {simLoading && (
                <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
                  <div className="flex justify-between text-xs font-bold text-slate-500 mb-2 uppercase"><span>Processing Segments</span><span>{simProgress}%</span></div>
                  <div className="w-full bg-slate-100 rounded-full h-2.5"><div className="bg-indigo-600 h-2.5 rounded-full transition-all duration-500" style={{ width: `${simProgress}%` }}></div></div>
                </div>
              )}

              {simResult && simResult.status === 'completed' && (
                <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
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
                  <div className="bg-white p-8 rounded-2xl shadow-sm border border-slate-200">
                    <h3 className="text-lg font-bold text-slate-900 mb-4">📊 Final Intelligence Report</h3>
                    <div className="prose prose-slate max-w-none"><ReactMarkdown components={markdownComponents}>{simResult.final_report}</ReactMarkdown></div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 🔥 PAYWALL MODAL */}
      {showPaywall && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-8 text-center relative animate-in zoom-in-95 duration-200">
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

      {/* 🔥 CREDITS & BILLING MODAL */}
      {showCreditsModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-8 relative animate-in zoom-in-95 duration-200">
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

            {/* Current Balance */}
            <div className="bg-slate-50 rounded-xl p-4 mb-6 text-center border border-slate-100">
              <div className="text-xs font-bold text-slate-400 uppercase mb-1">Available Balance</div>
              <div className={`text-4xl font-black ${credits > 10 ? 'text-emerald-600' : 'text-red-600'}`}>{credits}</div>
              <div className="text-xs text-slate-500 mt-1">
                {credits > 10 ? 'You have plenty of credits!' : 'Running low. Top up soon.'}
              </div>
            </div>

            {/* Pricing / Usage Info */}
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

            {/* Upgrade Button */}
            <button className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition shadow-lg shadow-indigo-200 mb-3">
              Upgrade to Pro ($19/mo) - Get 500 Credits
            </button>
            <button onClick={() => setShowCreditsModal(false)} className="w-full py-2 text-sm text-slate-500 hover:text-slate-700 transition">
              Close
            </button>
          </div>
        </div>
      )}

      {/* 🔥 EXPORT OVERLAY */}
      {isExporting && (
        <div className="fixed inset-0 z-50 bg-slate-100 overflow-y-auto">
          <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-8 py-4 flex items-center justify-between shadow-sm no-print">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Export Intelligence Report</h2>
              <p className="text-xs text-slate-500">Preview your document before saving as PDF</p>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setIsExporting(false)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition">Close</button>
              <button onClick={handlePrint} className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition flex items-center gap-2 shadow-sm">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
                Download PDF
              </button>
            </div>
          </div>

          <div id="printable-report" className="max-w-4xl mx-auto bg-white min-h-[297mm] my-8 p-12 shadow-lg print:shadow-none print:my-0 print:p-8">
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
                <h2 className="text-3xl font-bold text-slate-900 mb-2">
                  {sessions.find(s => s.id === sessionId)?.title || 'Intelligence Analysis Session'}
                </h2>
                <p className="text-sm text-slate-600">Comprehensive analysis covering market research, competitor intelligence, and strategic recommendations.</p>
              </div>
            </div>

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
                        {msg.metadata?.isLive && (
                          <span className="ml-2 px-2 py-0.5 bg-emerald-100 text-emerald-700 text-[10px] font-bold uppercase rounded-full border border-emerald-200">Live Data Included</span>
                        )}
                      </div>
                      <div className="pl-8">
                        <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>{msg.content}</ReactMarkdown>
                      </div>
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

      {/* 🔥 PRINT STYLES */}
      <style jsx global>{`
        @media print {
          body * { visibility: hidden; }
          #printable-report, #printable-report * { visibility: visible; }
          #printable-report { position: absolute; left: 0; top: 0; width: 100%; margin: 0; padding: 20px; box-shadow: none; }
          .no-print { display: none !important; }
          @page { size: A4; margin: 1.5cm; }
        }
      `}</style>
    </div>
  );
}