'use client';
import { useState, useRef, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const SUGGESTED_ACTIONS = [
  "Help me plan a complex project",
  "Explain a difficult concept simply",
  "Draft a professional email",
  "Analyze the pros and cons of a decision",
];

interface Message {
  id?: string; role: 'user' | 'assistant'; content: string;
  metadata?: { isLive?: boolean; intent?: string; fileName?: string };
}
interface Session { id: string; title: string; updated_at: string; }
interface ActionButton { label: string; id: string; }
interface VisualCard { type: string; url: string; caption: string; }

// 🔥 NEW: Mode toggles (ChatGPT-style menu)
interface ChatModes {
  attach: boolean;
  useMyData: boolean;
  liveWeb: boolean;
  deepDive: boolean;
  thinkThrough: boolean;
}

const MODE_OPTIONS = [
  { id: 'attach', label: 'Attach', desc: 'Upload files', icon: '📎', color: 'text-slate-600' },
  { id: 'useMyData', label: 'Use my data', desc: 'Pull audit & business context', icon: '📊', color: 'text-indigo-600' },
  { id: 'liveWeb', label: 'Live web', desc: 'Search for fresh facts', icon: '🌐', color: 'text-blue-600' },
  { id: 'deepDive', label: 'Deep dive', desc: 'Full analysis with verification', icon: '🔬', color: 'text-purple-600' },
  { id: 'thinkThrough', label: 'Think it through', desc: 'Step-by-step reasoning', icon: '🧠', color: 'text-emerald-600' },
];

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
  const [showHistory, setShowHistory] = useState(false);

  const [aiStatus, setAiStatus] = useState('');
  
  // 🔥 NEW: Mode menu state
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [modes, setModes] = useState<ChatModes>({
    attach: false,
    useMyData: false,
    liveWeb: false,
    deepDive: false,
    thinkThrough: false,
  });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const historyRef = useRef<HTMLDivElement>(null);
  const modeMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 160) + 'px';
    }
  }, [input]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (historyRef.current && !historyRef.current.contains(e.target as Node)) setShowHistory(false);
      if (modeMenuRef.current && !modeMenuRef.current.contains(e.target as Node)) setModeMenuOpen(false);
    };
    if (showHistory || modeMenuOpen) document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [showHistory, modeMenuOpen]);

  useEffect(() => { loadSessions(); loadCredits(); }, []);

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
      if (data.messages) { setMessages(data.messages); setSessionId(id); setShowHistory(false); }
    } catch (e) { console.error(e); }
  };

  const startNewSession = () => { 
    setMessages([]); setSessionId(null); setInput(''); setAttachedFile(null); setShowHistory(false);
    setModes({ attach: false, useMyData: false, liveWeb: false, deepDive: false, thinkThrough: false });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const allowedTypes = ['text/csv', 'text/plain', 'application/json', 'text/markdown'];
    if (!allowedTypes.includes(file.type) && !file.name.endsWith('.csv') && !file.name.endsWith('.txt')) { alert('Please upload a CSV, TXT, or JSON file.'); return; }
    if (file.size > 1024 * 1024) { alert('File is too large. Please upload a file smaller than 1MB.'); return; }
    const reader = new FileReader();
    reader.onload = (event) => { setAttachedFile({ name: file.name, content: event.target?.result as string }); };
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleExport = () => { if (messages.length === 0) return; setIsExporting(true); };
  const handlePrint = () => { window.print(); };

  const handleActionClick = (actionId: string, label: string) => {
    let triggerMsg = "";
    if (actionId === 'search') triggerMsg = "Please perform a live web search to find the latest information and trends regarding our current topic.";
    else if (actionId === 'audit') triggerMsg = "Please run a full website audit on my connected product and summarize the top 3 critical fixes.";
    else if (actionId === 'competitor') triggerMsg = "Please analyze my top competitors and identify their biggest weaknesses.";
    else triggerMsg = `Execute the suggested action: ${label}`;
    sendMessage(triggerMsg);
  };

  const sendMessage = async (text?: string) => {
    const msgText = text || input;
    if (!msgText.trim() || loading) return;
    if (credits <= 0) { setShowPaywall(true); return; }

    const userMsg: Message = { role: 'user', content: attachedFile ? `[Uploaded: ${attachedFile.name}]\n${msgText}` : msgText, metadata: { fileName: attachedFile?.name } };
    setMessages(prev => [...prev, userMsg]);
    setInput(''); setLoading(true); setAttachedFile(null); setAiStatus('');
    const streamingMsgId = `streaming-${Date.now()}`;
    setMessages(prev => [...prev, { id: streamingMsgId, role: 'assistant', content: '', metadata: {} }]);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }
    try {
      const res = await fetch('/api/ai-strategist', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-user-id': user.id },
        body: JSON.stringify({ 
          message: msgText, 
          history: messages, 
          sessionId, 
          fileContent: attachedFile?.content, 
          fileName: attachedFile?.name,
          modes // 🔥 NEW: send selected modes to API
        })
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
              if (parsed.status && parsed.message) setAiStatus(parsed.message);
              else if (parsed.token) { accumulatedContent += parsed.token; setAiStatus(''); setMessages(prev => prev.map(msg => msg.id === streamingMsgId ? { ...msg, content: accumulatedContent } : msg)); }
              else if (parsed.done) {
                setAiStatus('');
                setMessages(prev => prev.map(msg => msg.id === streamingMsgId ? { ...msg, content: accumulatedContent, metadata: { isLive: parsed.usedLiveScan, intent: parsed.intent } } : msg));
                setSessionId(parsed.sessionId); if (!sessionId) loadSessions(); loadCredits();
              }
            } catch (e) {}
          }
        }
      }
    } catch (err: any) { setMessages(prev => prev.map(msg => msg.id === streamingMsgId ? { ...msg, content: `⚠️ Error: ${err.message}` } : msg)); setAiStatus(''); }
    finally { setLoading(false); }
  };

    const parseAIResponse = (content: string): { text: string; actions: ActionButton[]; visuals: VisualCard[] } => {
    let text = content;
    let actions: ActionButton[] = [];
    let visuals: VisualCard[] = [];
    const jsonMatch = content.match(/```json\s*([\s\S]*?)\s*```/);
    if (jsonMatch) {
      try {
        const parsed = JSON.parse(jsonMatch[1]);
        text = content.replace(jsonMatch[0], '').trim();
        if (parsed.actions && Array.isArray(parsed.actions)) actions = parsed.actions;
        if (parsed.visuals && Array.isArray(parsed.visuals)) visuals = parsed.visuals;
      } catch (e) {}
    }
    // 🔥 strip [[1]] [[2]] citation markers from displayed chat text
    text = text.replace(/\s*\[\[\d+\]\]/g, '');
    return { text, actions, visuals };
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

  const activeModeCount = Object.values(modes).filter(Boolean).length;

  return (
    <div className="flex flex-col h-full bg-white relative">
      <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" accept=".csv,.txt,.json,.md" />

      <div className="h-14 md:h-16 border-b border-slate-200 flex items-center justify-between px-3 md:px-6 bg-white flex-shrink-0 print:hidden">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-base md:text-lg font-bold text-slate-900 whitespace-nowrap">AI Strategist</h1>
        </div>
        <div className="flex items-center gap-1.5 md:gap-2 flex-shrink-0 relative">
          <button onClick={startNewSession} className="px-2.5 md:px-3 py-1.5 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition whitespace-nowrap">+ New</button>
          <div ref={historyRef} className="relative">
            <button onClick={() => setShowHistory(v => !v)} className="px-2.5 md:px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition whitespace-nowrap">🕒 <span className="hidden sm:inline">History</span></button>
            {showHistory && (
              <div className="absolute right-0 mt-2 w-72 max-w-[85vw] bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden">
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-4 py-2 bg-slate-50 border-b border-slate-100">Recent Sessions</div>
                <div className="max-h-80 overflow-y-auto p-2 space-y-1">
                  {sessions.length === 0 ? (<div className="px-3 py-6 text-xs text-slate-400 text-center">No sessions yet.</div>) : sessions.map(session => (
                    <button key={session.id} onClick={() => loadSession(session.id)} className={`w-full text-left px-3 py-2.5 rounded-lg text-sm transition border ${sessionId === session.id ? 'bg-indigo-50 border-indigo-200 text-indigo-700' : 'border-transparent text-slate-600 hover:bg-slate-100'}`}>
                      <div className="truncate font-medium">{session.title}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{new Date(session.updated_at).toLocaleDateString()}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <button onClick={() => setShowCreditsModal(true)} className={`px-2.5 md:px-3 py-1.5 rounded-full text-xs font-bold border transition whitespace-nowrap ${credits > 10 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-700 border-red-200'}`}>⚡ {credits}</button>
          <button onClick={handleExport} className="px-2.5 md:px-3 py-1.5 text-xs font-medium bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 transition whitespace-nowrap">📄 <span className="hidden md:inline">Export</span></button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="max-w-3xl mx-auto px-3 md:px-6 py-6 space-y-5">
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center text-center py-10 md:py-16">
              <div className="w-14 h-14 bg-indigo-100 rounded-2xl flex items-center justify-center text-2xl mb-4">💬</div>
              <h2 className="text-xl md:text-2xl font-bold text-slate-900 mb-1">How can I help today?</h2>
              <p className="text-sm text-slate-500 mb-8 max-w-md">Ask anything — planning, writing, analysis, code, or research. I'll structure my answers and cite my sources.</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full">
                {SUGGESTED_ACTIONS.map((action, i) => (
                  <button key={i} onClick={() => sendMessage(action)} className="text-left p-4 bg-white border border-slate-200 rounded-xl hover:border-indigo-300 hover:shadow-md transition group">
                    <span className="text-sm font-medium text-slate-700 group-hover:text-indigo-700">{action}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((msg, i) => {
            const { text: cleanText, actions, visuals } = parseAIResponse(msg.content);
            return (
              <div key={msg.id || i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[88%] md:max-w-[80%] rounded-2xl px-4 py-3 md:px-5 md:py-4 shadow-sm border ${msg.role === 'user' ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-slate-200 text-slate-800'}`}>
                  {msg.role === 'assistant' ? (
                    <div className="prose prose-slate max-w-none prose-sm">
                      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>{cleanText || (loading && i === messages.length - 1 ? '' : '')}</ReactMarkdown>
                      {msg.metadata?.isLive && <span className="inline-block mt-2 text-[10px] font-bold text-emerald-600 bg-emerald-50 border border-emerald-100 px-2 py-0.5 rounded-full">🔍 Live web data</span>}
                      {visuals.length > 0 && (
                        <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-3">
                          {visuals.map((visual, idx) => (
                            <div key={idx} className="bg-slate-50 border border-slate-200 rounded-xl overflow-hidden">
                              <div className="bg-slate-100 px-3 py-1.5 text-[10px] font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200 flex items-center gap-2">
                                {visual.type === 'mobile' ? '📱' : '🖥️'} {visual.caption}
                              </div>
                              <img src={visual.url} alt={visual.caption} className="w-full h-auto object-cover" loading="lazy" />
                            </div>
                          ))}
                        </div>
                      )}
                      {actions.length > 0 && (
                        <div className="flex flex-wrap gap-2 mt-4 pt-3 border-t border-slate-100">
                          {actions.map((action, idx) => (
                            <button key={idx} onClick={() => handleActionClick(action.id, action.label)} disabled={loading} className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 rounded-lg text-xs font-bold transition flex items-center gap-1.5 disabled:opacity-50">
                              {action.id === 'search' && '🔍'}
                              {action.id === 'audit' && '📊'}
                              {action.id === 'competitor' && '🕵️'}
                              {action.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (<div className="whitespace-pre-wrap text-sm md:text-[15px] leading-relaxed">{msg.content}</div>)}
                </div>
              </div>
            );
          })}
          {loading && messages[messages.length - 1]?.role === 'user' && (
            <div className="flex justify-start">
              <div className="bg-white border border-slate-200 rounded-2xl px-5 py-4 shadow-sm"><div className="flex gap-1.5"><div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce"></div><div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{animationDelay:'75ms'}}></div><div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{animationDelay:'150ms'}}></div></div></div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* 🔥 INPUT AREA with Mode Menu */}
      <div className="flex-shrink-0 border-t border-slate-200 bg-white px-3 md:px-6 py-3">
        <div className="max-w-3xl mx-auto">
          {attachedFile && (
            <div className="mb-2 inline-flex items-center gap-2 px-3 py-1.5 bg-indigo-50 border border-indigo-100 rounded-lg text-xs text-indigo-700">
              📎 {attachedFile.name}
              <button onClick={() => setAttachedFile(null)} className="text-indigo-400 hover:text-indigo-700">✕</button>
            </div>
          )}
          
          {/* 🔥 Active mode chips */}
          {activeModeCount > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {MODE_OPTIONS.filter(m => modes[m.id as keyof ChatModes]).map(m => (
                <span key={m.id} className="inline-flex items-center gap-1 px-2 py-1 bg-slate-100 border border-slate-200 rounded-md text-[10px] font-bold text-slate-700">
                  {m.icon} {m.label}
                  <button onClick={() => setModes(prev => ({ ...prev, [m.id]: false }))} className="text-slate-400 hover:text-slate-700 ml-1">✕</button>
                </span>
              ))}
            </div>
          )}

          {aiStatus && (
            <div className="mb-2 text-xs text-indigo-600 flex items-center gap-2">
              <div className="w-2 h-2 bg-indigo-500 rounded-full animate-pulse"></div>{aiStatus}
            </div>
          )}
          
          <div className="flex items-end gap-2 bg-white border border-slate-200 rounded-xl p-2 focus-within:border-indigo-500 focus-within:ring-1 focus-within:ring-indigo-500 transition">
            {/* 🔥 Mode Menu Button */}
            <div ref={modeMenuRef} className="relative">
              <button 
                onClick={() => setModeMenuOpen(v => !v)}
                className={`p-2 rounded-lg transition flex-shrink-0 ${activeModeCount > 0 ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                title="Select modes"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6"/></svg>
              </button>
              
              {/* 🔥 Mode Menu Popover */}
              {modeMenuOpen && (
                <div className="absolute bottom-full left-0 mb-2 w-72 bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden">
                  <div className="px-4 py-2 bg-slate-50 border-b border-slate-100">
                    <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Enhance your question</div>
                  </div>
                  <div className="p-2 space-y-1 max-h-80 overflow-y-auto">
                    {MODE_OPTIONS.map(option => {
                      const isActive = modes[option.id as keyof ChatModes];
                      return (
                        <button
                          key={option.id}
                          onClick={() => {
                            if (option.id === 'attach') {
                              fileInputRef.current?.click();
                              setModeMenuOpen(false);
                            } else {
                              setModes(prev => ({ ...prev, [option.id]: !prev[option.id as keyof ChatModes] }));
                            }
                          }}
                          className={`w-full text-left px-3 py-2.5 rounded-lg transition flex items-start gap-3 ${isActive ? 'bg-indigo-50 border border-indigo-200' : 'hover:bg-slate-50 border border-transparent'}`}
                        >
                          <span className={`text-lg flex-shrink-0 mt-0.5 ${option.color}`}>{option.icon}</span>
                          <div className="flex-1 min-w-0">
                            <div className={`text-sm font-bold ${isActive ? 'text-indigo-700' : 'text-slate-900'}`}>{option.label}</div>
                            <div className="text-[10px] text-slate-500 mt-0.5">{option.desc}</div>
                          </div>
                          {isActive && <span className="text-indigo-600 text-xs font-bold flex-shrink-0">✓</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
              placeholder="Ask anything..."
              disabled={loading}
              rows={1}
              className="flex-1 px-2 py-2 bg-transparent focus:outline-none resize-none text-sm text-slate-900 placeholder-slate-400 disabled:opacity-50"
              style={{ minHeight: '40px', maxHeight: '160px' }}
            />
            <button onClick={() => sendMessage()} disabled={loading || !input.trim()} className="p-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition disabled:opacity-40 flex-shrink-0">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 12l14 0M12 5l7 7-7 7" /></svg>
            </button>
          </div>
          <p className="text-center mt-2 text-[10px] text-slate-400">AI can make mistakes. Verify important information.</p>
        </div>
      </div>

      {showPaywall && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 md:p-8 text-center relative">
            <button onClick={() => setShowPaywall(false)} className="absolute top-4 right-4 text-slate-400 hover:text-slate-600"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg></button>
            <div className="w-16 h-16 bg-indigo-100 rounded-full flex items-center justify-center mx-auto mb-4"><span className="text-3xl">🔒</span></div>
            <h2 className="text-2xl font-bold text-slate-900 mb-2">Intelligence Limit Reached</h2>
            <p className="text-slate-600 mb-6">You've used all your free credits. Upgrade to Pro for unlimited AI assistance.</p>
            <div className="space-y-3">
              <button className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition">Upgrade to Pro ($19/mo)</button>
              <button onClick={() => setShowPaywall(false)} className="w-full py-3 bg-white border border-slate-200 text-slate-700 font-medium rounded-xl hover:bg-slate-50 transition">Maybe Later</button>
            </div>
          </div>
        </div>
      )}

      {showCreditsModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 md:p-8 relative">
            <button onClick={() => setShowCreditsModal(false)} className="absolute top-4 right-4 text-slate-400 hover:text-slate-600"><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg></button>
            <div className="text-center mb-6">
              <div className="w-16 h-16 bg-indigo-100 rounded-full flex items-center justify-center mx-auto mb-4"><span className="text-3xl">⚡</span></div>
              <h2 className="text-2xl font-bold text-slate-900">Your Credits</h2>
            </div>
            <div className="bg-slate-50 rounded-xl p-4 mb-6 text-center border border-slate-100">
              <div className="text-xs font-bold text-slate-400 uppercase mb-1">Available Balance</div>
              <div className={`text-4xl font-black ${credits > 10 ? 'text-emerald-600' : 'text-red-600'}`}>{credits}</div>
            </div>
            <div className="flex items-center justify-between text-sm p-3 bg-white border border-slate-200 rounded-lg mb-6">
              <span className="text-slate-700">💬 AI Chat Message</span><span className="font-bold text-slate-900">1 Credit</span>
            </div>
            <button className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition mb-3">Upgrade to Pro ($19/mo)</button>
            <button onClick={() => setShowCreditsModal(false)} className="w-full py-2 text-sm text-slate-500 hover:text-slate-700 transition">Close</button>
          </div>
        </div>
      )}

      {isExporting && (
        <div className="fixed inset-0 z-50 bg-slate-100 overflow-y-auto">
          <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-4 md:px-8 py-4 flex items-center justify-between shadow-sm no-print">
            <div><h2 className="text-base md:text-lg font-bold text-slate-900">Export Chat Report</h2><p className="text-xs text-slate-500">Preview before saving as PDF</p></div>
            <div className="flex gap-2 md:gap-3">
              <button onClick={() => setIsExporting(false)} className="px-3 md:px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition">Close</button>
              <button onClick={handlePrint} className="px-3 md:px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition">🖨️ Download PDF</button>
            </div>
          </div>
          <div id="printable-report" className="max-w-4xl mx-auto bg-white min-h-[297mm] my-4 md:my-8 p-6 md:p-12 shadow-lg print:shadow-none print:my-0 print:p-8">
            <div className="border-b-2 border-indigo-600 pb-6 mb-10">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3"><div className="w-10 h-10 bg-indigo-600 rounded-lg flex items-center justify-center text-white font-bold text-lg">PI</div><div><h1 className="text-2xl font-bold text-slate-900">ProductIntel</h1><p className="text-xs text-slate-500 uppercase tracking-wider">AI Chat Transcript</p></div></div>
                <p className="text-sm font-medium text-slate-900">{new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
              </div>
            </div>
            <div className="space-y-8">
              {messages.map((msg, i) => (
                <div key={i} className="break-inside-avoid">
                  {msg.role === 'user' ? (
                    <div className="mb-6"><div className="flex items-center gap-2 mb-2"><div className="w-6 h-6 rounded-full bg-slate-200 flex items-center justify-center text-xs font-bold text-slate-600">U</div><h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">User Query</h3></div><p className="text-slate-700 pl-8 font-medium">{msg.content.replace(/\[Uploaded:.*?\]\n?/, '')}</p></div>
                  ) : (
                    <div className="mb-8"><div className="flex items-center gap-2 mb-4"><div className="w-6 h-6 rounded-full bg-indigo-600 flex items-center justify-center text-xs font-bold text-white">AI</div><h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">AI Response</h3></div><div className="pl-8"><ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>{parseAIResponse(msg.content).text}</ReactMarkdown></div></div>
                  )}
                </div>
              ))}
            </div>
            <div className="mt-16 pt-6 border-t border-slate-200 text-center"><p className="text-xs text-slate-400">© {new Date().getFullYear()} ProductIntel. Confidential.</p></div>
          </div>
        </div>
      )}

      <style jsx global>{`
        @media print {
          body * { visibility: hidden; }
          #printable-report, #printable-report * { visibility: visible; }
          #printable-report { position: absolute; left: 0; top: 0; width: 100%; margin: 0; padding: 40px; box-shadow: none; background: white; }
          .no-print { display: none !important; }
          @page { size: A4; margin: 1cm; }
        }
      `}</style>
    </div>
  );
}