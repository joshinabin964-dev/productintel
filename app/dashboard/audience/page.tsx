'use client';
import { useState, useRef, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const SUGGESTED_ACTIONS = [
  "Analyze my market size and opportunities",
  "Find weaknesses in my top 3 competitors",
  "Audit my website for SEO and UX issues",
  "Evaluate my business idea feasibility",
  "Scan for real-time customer complaints",
  "Generate a SWOT analysis for my niche"
];

interface Message {
  id?: string;
  role: 'user' | 'assistant';
  content: string;
  metadata?: { isLive?: boolean; intent?: string; fileName?: string };
}

interface Session {
  id: string;
  title: string;
  updated_at: string;
}

export default function AIMarketStrategist() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [attachedFile, setAttachedFile] = useState<{ name: string; content: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    loadSessions();
  }, []);

  const loadSessions = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    try {
      const res = await fetch('/api/ai-strategist', { headers: { 'x-user-id': user.id } });
      const data = await res.json();
      if (data.sessions) setSessions(data.sessions);
    } catch (e) { console.error('Failed to load sessions', e); }
  };

  const loadSession = async (id: string) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    try {
      const res = await fetch(`/api/ai-strategist?sessionId=${id}`, { headers: { 'x-user-id': user.id } });
      const data = await res.json();
      if (data.messages) {
        setMessages(data.messages);
        setSessionId(id);
      }
    } catch (e) { console.error('Failed to load session', e); }
  };

  const startNewSession = () => {
    setMessages([]);
    setSessionId(null);
    setInput('');
    setAttachedFile(null);
  };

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

  // 🔥 EXPORT REPORT FUNCTION
  const handleExport = () => {
    if (messages.length === 0) return;
    let mdContent = `# ProductIntel AI Analysis Report\n\n`;
    mdContent += `**Generated:** ${new Date().toLocaleString()}\n\n---\n\n`;
    
    messages.forEach(msg => {
      const role = msg.role === 'user' ? '👤 **User**' : '🤖 **AI Strategist**';
      mdContent += `### ${role}\n\n${msg.content}\n\n---\n\n`;
    });

    const blob = new Blob([mdContent], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ProductIntel-Report-${new Date().toISOString().slice(0,10)}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // 🔥 STREAMING SEND MESSAGE
  const sendMessage = async (text?: string) => {
    const msgText = text || input;
    if (!msgText.trim() || loading) return;
    
    const userMsg: Message = { 
      role: 'user', 
      content: attachedFile ? `[Uploaded: ${attachedFile.name}]\n${msgText}` : msgText,
      metadata: { fileName: attachedFile?.name }
    };
    
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setLoading(true);
    setAttachedFile(null);

    // Add a placeholder for the streaming AI response
    const streamingMsgId = `streaming-${Date.now()}`;
    setMessages(prev => [...prev, { 
      id: streamingMsgId,
      role: 'assistant', 
      content: '',
      metadata: {} 
    }]);

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }

    try {
      const res = await fetch('/api/ai-strategist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-user-id': user.id },
        body: JSON.stringify({ 
          message: msgText, 
          history: messages, // Send previous history (excluding the new user msg for now to avoid dupes in backend logic if needed, but backend handles slice)
          sessionId,
          fileContent: attachedFile?.content,
          fileName: attachedFile?.name
        })
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || 'Failed to fetch');
      }

      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      let accumulatedContent = '';

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value, { stream: true });
          const lines = chunk.split('\n').filter(line => line.startsWith('data: '));

          for (const line of lines) {
            const dataStr = line.replace('data: ', '');
            try {
              const parsed = JSON.parse(dataStr);
              
              if (parsed.token) {
                accumulatedContent += parsed.token;
                // Update the streaming message in real-time
                setMessages(prev => prev.map(msg => 
                  msg.id === streamingMsgId ? { ...msg, content: accumulatedContent } : msg
                ));
              } 
              else if (parsed.done) {
                // Stream finished. Finalize metadata.
                setMessages(prev => prev.map(msg => 
                  msg.id === streamingMsgId ? { 
                    ...msg, 
                    content: accumulatedContent,
                    metadata: { 
                      isLive: parsed.usedLiveScan, 
                      intent: parsed.intent 
                    } 
                  } : msg
                ));
                setSessionId(parsed.sessionId);
                if (!sessionId) loadSessions();
              }
              else if (parsed.error) {
                throw new Error(parsed.error);
              }
            } catch (e) {
              // Ignore partial JSON parse errors during stream
            }
          }
        }
      }
    } catch (err: any) {
      setMessages(prev => prev.map(msg => 
        msg.id === streamingMsgId ? { ...msg, content: `⚠️ Error: ${err.message}` } : msg
      ));
    } finally {
      setLoading(false);
    }
  };

  // 🔥 CUSTOM MARKDOWN COMPONENTS
  const markdownComponents = {
    h2: ({ children }: { children: React.ReactNode }) => {
      const text = String(children);
      const icon = text.match(/^(🧠|📊|🔍|💥|🚀|⚠️|✅|🎯|🛠️|📏)/)?.[1] || '📌';
      const title = text.replace(/^[^\w\s]*\s*/, '').toUpperCase();
      return (
        <div className="flex items-center gap-2 mt-6 mb-3 pb-2 border-b border-slate-100">
          <span className="text-lg">{icon}</span>
          <h4 className="font-bold text-slate-800 uppercase tracking-wide text-xs">{title}</h4>
        </div>
      );
    },
    table: ({ children }: { children: React.ReactNode }) => (
      <div className="overflow-x-auto my-4 border border-slate-200 rounded-lg">
        <table className="min-w-full divide-y divide-slate-200 text-sm">{children}</table>
      </div>
    ),
    thead: ({ children }: { children: React.ReactNode }) => <thead className="bg-slate-50">{children}</thead>,
    th: ({ children }: { children: React.ReactNode }) => <th className="px-4 py-2 text-left font-semibold text-slate-700">{children}</th>,
    td: ({ children }: { children: React.ReactNode }) => <td className="px-4 py-2 text-slate-600 border-t border-slate-100">{children}</td>,
    ul: ({ children }: { children: React.ReactNode }) => <ul className="list-disc ml-5 space-y-1 my-3 text-slate-700">{children}</ul>,
    ol: ({ children }: { children: React.ReactNode }) => <ol className="list-decimal ml-5 space-y-1 my-3 text-slate-700">{children}</ol>,
    li: ({ children }: { children: React.ReactNode }) => <li className="pl-1 text-slate-700">{children}</li>,
    p: ({ children }: { children: React.ReactNode }) => <p className="mb-3 text-slate-700 leading-relaxed">{children}</p>,
    strong: ({ children }: { children: React.ReactNode }) => <strong className="font-semibold text-slate-900">{children}</strong>,
    em: ({ children }: { children: React.ReactNode }) => <em className="text-slate-600 italic">{children}</em>,
    code: ({ className, children, ...props }: any) => {
      const isInline = !className;
      if (isInline) return <code className="bg-slate-100 text-indigo-600 px-1.5 py-0.5 rounded text-xs font-mono" {...props}>{children}</code>;
      return (
        <pre className="bg-slate-900 text-slate-100 p-4 rounded-lg overflow-x-auto my-4 text-sm font-mono">
          <code {...props}>{children}</code>
        </pre>
      );
    },
    blockquote: ({ children }: { children: React.ReactNode }) => <blockquote className="border-l-4 border-indigo-200 pl-4 italic text-slate-600 my-4">{children}</blockquote>,
    hr: () => <hr className="my-6 border-slate-200" />
  };

  return (
    <div className="flex h-[calc(100vh-80px)] bg-white">
      <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" accept=".csv,.txt,.json,.md" />

      {/* Sidebar */}
      <div className="w-72 border-r border-slate-200 bg-slate-50 flex flex-col shrink-0">
        <div className="p-4 border-b border-slate-200 bg-white">
          <button onClick={startNewSession} className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium transition flex items-center justify-center gap-2 shadow-sm">
            <span className="text-lg leading-none">+</span> New Intelligence Session
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-3 space-y-1">
          <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider px-3 py-2 mt-2">Recent Sessions</div>
          {sessions.map(session => (
            <button
              key={session.id}
              onClick={() => loadSession(session.id)}
              className={`w-full text-left px-3 py-3 rounded-lg text-sm transition border ${
                sessionId === session.id 
                  ? 'bg-white border-indigo-200 text-indigo-700 shadow-sm' 
                  : 'border-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <div className="truncate font-medium">{session.title}</div>
              <div className="text-[10px] text-slate-400 mt-1">
                {new Date(session.updated_at).toLocaleDateString()} • {new Date(session.updated_at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col min-w-0 bg-white">
        {/* Header */}
        <div className="h-16 border-b border-slate-200 flex items-center justify-between px-6 bg-white sticky top-0 z-10">
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-bold text-slate-900">Market, Business & Website Intelligence AI</h1>
          </div>
          <div className="flex gap-2">
            <button onClick={() => fileInputRef.current?.click()} className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition flex items-center gap-2">
              <span>📁</span> Upload Data
            </button>
            <button onClick={handleExport} className="px-3 py-1.5 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition flex items-center gap-2 shadow-sm">
              <span>📄</span> Export Report
            </button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-white">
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
              <div className={`max-w-[85%] rounded-2xl p-5 sm:p-6 shadow-sm border ${
                msg.role === 'user' 
                  ? 'bg-indigo-600 border-indigo-600 text-white' 
                  : 'bg-white border-slate-200 text-slate-800'
              }`}>
                {msg.role === 'assistant' && msg.metadata?.isLive && (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold uppercase rounded-full mb-3 tracking-wide">
                    <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse"></span>
                    Live Web Scan Active
                  </div>
                )}
                {msg.role === 'assistant' ? (
                  <div className="prose prose-slate max-w-none prose-sm">
                    <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                      {msg.content || (loading && i === messages.length - 1 ? 'Thinking...' : '')}
                    </ReactMarkdown>
                  </div>
                ) : (
                  <div className="whitespace-pre-wrap text-sm sm:text-base leading-relaxed font-medium">{msg.content}</div>
                )}
              </div>
            </div>
          ))}
          
          {loading && messages[messages.length - 1]?.role === 'user' && (
            <div className="flex justify-start">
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

        {/* Input Area */}
        <div className="p-6 border-t border-slate-200 bg-white">
          <div className="max-w-4xl mx-auto">
            {attachedFile && (
              <div className="mb-3 flex items-center justify-between bg-indigo-50 border border-indigo-100 rounded-lg px-4 py-2">
                <div className="flex items-center gap-2 text-sm text-indigo-700">
                  <span>📎</span>
                  <span className="font-medium truncate max-w-[300px]">{attachedFile.name}</span>
                  <span className="text-xs text-indigo-400">Ready to analyze</span>
                </div>
                <button onClick={() => setAttachedFile(null)} className="text-indigo-400 hover:text-indigo-700 transition">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>
            )}

            <div className="relative bg-white border border-slate-200 rounded-xl p-2 focus-within:border-indigo-500 focus-within:ring-1 focus-within:ring-indigo-500 transition-shadow shadow-sm">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }}}
                placeholder={attachedFile ? "Ask a question about the uploaded file..." : "Ask about markets, competitors, websites, strategy..."}
                disabled={loading}
                rows={1}
                className="w-full pl-4 pr-14 py-3 bg-transparent focus:outline-none resize-none text-sm disabled:opacity-50 text-slate-900 placeholder-slate-400"
                style={{ minHeight: '52px', maxHeight: '150px' }}
              />
              <button
                onClick={() => sendMessage()}
                disabled={loading || !input.trim()}
                className="absolute right-3 bottom-3 p-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" /></svg>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}