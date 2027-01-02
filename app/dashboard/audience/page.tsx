'use client';
import { useState, useRef, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

// 🔥 Universal suggestions for any user
const SUGGESTED_ACTIONS = [
  "Help me plan a complex project",
  "Explain a difficult concept simply",
  "Draft a professional email",
  "Analyze the pros and cons of a decision"
];

interface Message {
  id?: string; role: 'user' | 'assistant'; content: string;
  metadata?: { isLive?: boolean; intent?: string; fileName?: string };
}
interface Session { id: string; title: string; updated_at: string; }

export default function AIUniversalChat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [attachedFile, setAttachedFile] = useState<{ name: string; content: string } | null>(null);

  const [credits, setCredits] = useState(0);
  const [showPaywall, setShowPaywall] = useState(false);
  const [showCreditsModal, setShowCreditsModal] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const [aiStatus, setAiStatus] = useState('');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-scroll to bottom on new messages
  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);
  
  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 150) + 'px';
    }
  }, [input]);

  useEffect(() => {
    loadSessions();
    loadCredits();
  }, []);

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

  const startNewSession = () => { setMessages([]); setSessionId(null); setInput(''); setAttachedFile(null); setMobileSidebarOpen(false); };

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
    <div className="h-[100dvh] bg-white relative flex flex-col lg:flex-row overflow-hidden">
      <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" accept=".csv,.txt,.json,.md" />

      {/* 🔥 MOBILE SIDEBAR OVERLAY */}
      {mobileSidebarOpen && <div onClick={() => setMobileSidebarOpen(false)} className="lg:hidden fixed inset-0 bg-black/40 backdrop-blur-sm z-30" />}

      {/* 🔥 SIDEBAR: Slide-in drawer on mobile, fixed on desktop */}
      <aside className={`${mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'} lg:translate-x-0 fixed lg:sticky top-0 left-0 z-40 h-[100dvh] w-72 max-w-[85vw] border-r border-slate-200 bg-slate-50 flex flex-col transition-transform duration-300 ease-in-out print:hidden`}>
        <div className="p-4 border-b border-slate-200 bg-white">
          <button
            onClick={startNewSession}
            className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium transition flex items-center justify-center gap-2 shadow-sm"
          >
            <span className="text-lg leading-none">+</span> New Chat
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1">
          <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider px-3 py-2 mt-2">Recent Sessions</div>
          {sessions.length === 0 ? (
            <div className="px-3 py-4 text-xs text-slate-400 text-center">No sessions yet.</div>
          ) : (
            sessions.map(session => (
              <button key={session.id} onClick={() => loadSession(session.id)} className={`w-full text-left px-3 py-3 rounded-lg text-sm transition border ${sessionId === session.id ? 'bg-white border-indigo-200 text-indigo-700 shadow-sm' : 'border-transparent text-slate-600 hover:bg-slate-100'}`}>
                <div className="truncate font-medium">{session.title}</div>
                <div className="text-[10px] text-slate-400 mt-1">{new Date(session.updated_at).toLocaleDateString()}</div>
              </button>
            ))
          )}
        </div>
      </aside>

      {/* 🔥 MAIN CONTENT */}
      <div className="flex-1 flex flex-col min-w-0 bg-white h-full">
        {/* 🔥 HEADER */}
        <div className="h-16 border-b border-slate-200 flex items-center justify-between px-4 md:px-6 bg-white sticky top-0 z-20 print:hidden flex-shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={() => setMobileSidebarOpen(true)} className="lg:hidden flex items-center gap-1.5 px-2 py-1.5 -ml-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition flex-shrink-0">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16"/></svg>
            </button>
            <h1 className="text-lg font-bold text-slate-900 whitespace-nowrap">AI Strategist</h1>
          </div>
          <div className="flex items-center gap-2 md:gap-3 flex-shrink-0">
            <button
              onClick={() => setShowCreditsModal(true)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border transition hover:scale-105 cursor-pointer whitespace-nowrap ${credits > 10 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-700 border-red-200'}`}
            >
              ⚡ {credits}
            </button>
            <button onClick={() => fileInputRef.current?.click()} className="hidden sm:flex px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition items-center gap-1">📁 Upload</button>
            <button onClick={handleExport} className="px-3 py-1.5 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition whitespace-nowrap hidden sm:block">📄 Export</button>
          </div>
        </div>

        {/* 🔥 CHAT AREA */}
        <div className="flex-1 flex flex-col overflow-hidden relative">
          <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6 pb-32">
            {messages.length === 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-8 max-w-4xl mx-auto px-2">
                {SUGGESTED_ACTIONS.map((action, i) => (
                  <button key={i} onClick={() => sendMessage(action)} className="text-left p-4 md:p-5 bg-white border border-slate-200 rounded-xl hover:border-indigo-300 hover:shadow-md transition group">
                    <span className="text-sm font-medium text-slate-700 group-hover:text-indigo-700">{action}</span>
                  </button>
                ))}
              </div>
            )}
            {messages.map((msg, i) => (
              <div key={msg.id || i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'} px-2 md:px-0`}>
                <div className={`max-w-[95%] md:max-w-[85%] rounded-2xl p-4 sm:p-6 shadow-sm border ${msg.role === 'user' ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-slate-200 text-slate-800'}`}>
                  {msg.role === 'assistant' ? (
                    <div className="prose prose-slate max-w-none prose-sm">
                      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>{msg.content || (loading && i === messages.length - 1 ? 'Thinking...' : '')}</ReactMarkdown>
                    </div>
                  ) : (<div className="whitespace-pre-wrap text-sm sm:text-base leading-relaxed font-medium">{msg.content}</div>)}
                </div>
              </div>
            ))}
            {loading && messages[messages.length - 1]?.role === 'user' && (
              <div className="flex justify-start px-2 md:px-0">
                <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                  <div className="flex gap-1.5">
                    <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce"></div>
                    <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce delay-75"></div>
                    <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce delay-150"></div>
                  </div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* 🔥 INPUT AREA (Sticky at bottom) */}
          <div className="absolute bottom-0 left-0 right-0 p-4 md:p-6 bg-white border-t border-slate-200 z-10">
            <div className="max-w-4xl mx-auto relative bg-white border border-slate-200 rounded-xl p-2 focus-within:border-indigo-500 focus-within:ring-1 focus-within:ring-indigo-500 transition-shadow shadow-lg">
              {aiStatus && (
                <div className="absolute -top-10 left-0 right-0 flex justify-center pointer-events-none">
                  <div className="bg-indigo-50 text-indigo-700 text-xs font-medium px-4 py-1.5 rounded-full border border-indigo-200 flex items-center gap-2 shadow-sm">
                    <div className="w-2 h-2 bg-indigo-500 rounded-full animate-pulse"></div>
                    <span>{aiStatus}</span>
                  </div>
                </div>
              )}
              <textarea 
                ref={textareaRef}
                value={input} 
                onChange={(e) => setInput(e.target.value)} 
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }}} 
                placeholder="Ask anything..." 
                disabled={loading} 
                rows={1} 
                className="w-full pl-4 pr-14 py-3 bg-transparent focus:outline-none resize-none text-sm disabled:opacity-50 text-slate-900 placeholder-slate-400" 
                style={{ minHeight: '52px', maxHeight: '150px' }} 
              />
              <button onClick={() => sendMessage()} disabled={loading || !input.trim()} className="absolute right-3 bottom-3 p-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition disabled:opacity-50">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" /></svg>
              </button>
            </div>
            <div className="text-center mt-2 text-[10px] text-slate-400 hidden md:block">
              AI can make mistakes. Verify important information.
            </div>
          </div>
        </div>
      </div>

      {/* 🔥 MODALS (Paywall, Credits, Export) - Kept same as before but cleaned up */}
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
            <p className="text-slate-600 mb-6">You've used all your free credits. Upgrade to Pro to unlock unlimited AI assistance.</p>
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
              <h2 className="text-base md:text-lg font-bold text-slate-900">Export Chat Report</h2>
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
                    <p className="text-xs text-slate-500 uppercase tracking-wider">AI Chat Transcript</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-sm font-medium text-slate-900">{new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
                </div>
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
                        <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">AI Response</h3>
                      </div>
                      <div className="pl-8"><ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>{msg.content}</ReactMarkdown></div>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="mt-16 pt-6 border-t border-slate-200 text-center">
              <p className="text-xs text-slate-400">© {new Date().getFullYear()} ProductIntel. Confidential.</p>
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
        }
      `}</style>
    </div>
  );
}