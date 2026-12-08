'use client';
import { useState, useRef, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';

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
  metadata?: { isLive?: boolean; intent?: string };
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
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Load sessions on mount
  useEffect(() => {
    loadSessions();
  }, []);

  const loadSessions = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    
    const res = await fetch('/api/ai-strategist', { headers: { 'x-user-id': user.id } });
    const data = await res.json();
    if (data.sessions) setSessions(data.sessions);
  };

  const loadSession = async (id: string) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    
    const res = await fetch(`/api/ai-strategist?sessionId=${id}`, { headers: { 'x-user-id': user.id } });
    const data = await res.json();
    if (data.messages) {
      setMessages(data.messages);
      setSessionId(id);
    }
  };

  const startNewSession = () => {
    setMessages([]);
    setSessionId(null);
    setInput('');
  };

  const sendMessage = async (text?: string) => {
    const msgText = text || input;
    if (!msgText.trim() || loading) return;
    
    const userMsg: Message = { role: 'user', content: msgText };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    const { data: { user } } = await supabase.auth.getUser();
    try {
      const res = await fetch('/api/ai-strategist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-user-id': user!.id },
        body: JSON.stringify({ message: msgText, history: messages, sessionId })
      });
      const data = await res.json();
      
      if (res.ok) {
        setMessages(prev => [...prev, { 
          role: 'assistant', 
          content: data.response,
          metadata: { isLive: data.usedLiveScan, intent: data.intent }
        }]);
        setSessionId(data.sessionId);
        
        // Refresh session list to show updated title
        if (!sessionId) loadSessions();
      } else {
        setMessages(prev => [...prev, { role: 'assistant', content: `⚠️ Error: ${data.error}` }]);
      }
    } catch (err) {
      setMessages(prev => [...prev, { role: 'assistant', content: '⚠️ Network error. Please try again.' }]);
    } finally {
      setLoading(false);
    }
  };

  // 🔥 PROFESSIONAL FUTURIST RENDERER
  const renderStructuredResponse = (content: string) => {
    const sections = [
      { header: '## 🧠 UNDERSTANDING', title: 'Understanding', icon: '🧠', accent: '#6366f1' },
      { header: '## 📊 EVIDENCE', title: 'Evidence', icon: '📊', accent: '#8b5cf6' },
      { header: '## 🔍 ANALYSIS', title: 'Analysis', icon: '🔍', accent: '#a855f7' },
      { header: '## 💥 IMPACT', title: 'Business Impact', icon: '💥', accent: '#ec4899' },
      { header: '## 🚀 OPPORTUNITY', title: 'Opportunity', icon: '🚀', accent: '#10b981' },
      { header: '## ⚠️ RISK', title: 'Risk Assessment', icon: '⚠️', accent: '#f59e0b' },
      { header: '## ✅ RECOMMENDATION', title: 'Recommendation', icon: '✅', accent: '#06b6d4' },
      { header: '## 🎯 PRIORITY', title: 'Priority Level', icon: '🎯', accent: '#3b82f6' },
      { header: '## 🛠️ IMPLEMENTATION', title: 'Implementation Plan', icon: '🛠️', accent: '#f97316' },
      { header: '## 📏 MEASUREMENT', title: 'Success Metrics', icon: '📏', accent: '#14b8a6' }
    ];

    let html = content;
    
    // Replace section headers with styled divs
    sections.forEach(sec => {
      const regex = new RegExp(sec.header.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
      html = html.replace(regex, `<div class="section-card" style="border-left: 3px solid ${sec.accent};"><div class="section-header"><span class="section-icon">${sec.icon}</span><h3>${sec.title}</h3></div>`);
    });

    // Close section divs
    html = html.replace(/<\/div><br \/><div class="section-card"/g, '</div><div class="section-card"');
    
    // Format markdown
    html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\*(.*?)\*/g, '<em>$1</em>');
    html = html.replace(/^- (.*)/gm, '<li class="checklist-item">$1</li>');
    html = html.replace(/^(\d+)\. (.*)/gm, '<li class="numbered-item">$2</li>');
    html = html.replace(/\n/g, '<br />');
    
    // Add closing tags
    const openCount = (html.match(/class="section-card"/g) || []).length;
    html += '</div>'.repeat(openCount);
    
    return <div className="futuristic-content" dangerouslySetInnerHTML={{ __html: html }} />;
  };

  return (
    <div className="flex h-[calc(100vh-80px)] bg-[#050505] text-white font-sans">
      {/* Sidebar */}
      {sidebarOpen && (
        <div className="w-72 border-r border-white/10 bg-[#0a0a0a] flex flex-col">
          <div className="p-4 border-b border-white/10">
            <button onClick={startNewSession} className="w-full py-2.5 px-4 bg-gradient-to-r from-indigo-600 to-purple-600 rounded-lg text-sm font-medium hover:opacity-90 transition flex items-center justify-center gap-2">
              <span>+</span> New Intelligence Session
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-1">
            <div className="text-xs font-medium text-white/40 uppercase tracking-wider px-3 py-2">Recent Sessions</div>
            {sessions.map(session => (
              <button
                key={session.id}
                onClick={() => loadSession(session.id)}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm transition ${
                  sessionId === session.id 
                    ? 'bg-white/10 text-white' 
                    : 'text-white/60 hover:bg-white/5 hover:text-white/80'
                }`}
              >
                <div className="truncate font-medium">{session.title}</div>
                <div className="text-xs text-white/30 mt-0.5">
                  {new Date(session.updated_at).toLocaleDateString()}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <div className="h-16 border-b border-white/10 flex items-center justify-between px-6 bg-[#0a0a0a]/50 backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <button onClick={() => setSidebarOpen(!sidebarOpen)} className="p-2 hover:bg-white/10 rounded-lg transition">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" /></svg>
            </button>
            <h1 className="text-lg font-bold bg-gradient-to-r from-indigo-400 to-purple-400 bg-clip-text text-transparent">
              Market, Business & Website Intelligence AI
            </h1>
          </div>
          <div className="flex gap-2">
            <button className="px-3 py-1.5 text-xs font-medium bg-white/5 border border-white/10 rounded-lg hover:bg-white/10 transition">📁 Upload Data</button>
            <button className="px-3 py-1.5 text-xs font-medium bg-indigo-600/80 text-white rounded-lg hover:bg-indigo-600 transition">📄 Export Report</button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {messages.length === 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-12 max-w-4xl mx-auto">
              {SUGGESTED_ACTIONS.map((action, i) => (
                <button key={i} onClick={() => sendMessage(action)} className="text-left p-5 bg-white/5 border border-white/10 rounded-xl hover:border-indigo-500/50 hover:bg-white/10 transition group">
                  <span className="text-sm font-medium text-white/70 group-hover:text-white">{action}</span>
                </button>
              ))}
            </div>
          )}

          {messages.map((msg, i) => (
            <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-2xl p-6 ${
                msg.role === 'user' 
                  ? 'bg-gradient-to-br from-indigo-600 to-purple-600 text-white' 
                  : 'bg-white/5 border border-white/10 backdrop-blur-sm'
              }`}>
                {msg.role === 'assistant' && msg.metadata?.isLive && (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 text-[10px] font-bold uppercase rounded-full mb-4 tracking-wide">
                    <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-pulse"></span>
                    Live Web Scan Active
                  </div>
                )}
                {msg.role === 'assistant' ? renderStructuredResponse(msg.content) : (
                  <div className="whitespace-pre-wrap text-sm leading-relaxed font-medium">{msg.content}</div>
                )}
              </div>
            </div>
          ))}
          
          {loading && (
            <div className="flex justify-start">
              <div className="bg-white/5 border border-white/10 rounded-2xl p-6 backdrop-blur-sm">
                <div className="flex gap-1.5">
                  <div className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce"></div>
                  <div className="w-2 h-2 bg-purple-400 rounded-full animate-bounce delay-75"></div>
                  <div className="w-2 h-2 bg-pink-400 rounded-full animate-bounce delay-150"></div>
                </div>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <div className="p-6 border-t border-white/10 bg-[#0a0a0a]/50 backdrop-blur-xl">
          <div className="relative bg-white/5 border border-white/10 rounded-2xl p-2 focus-within:border-indigo-500/50 transition">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }}}
              placeholder="Ask about markets, competitors, websites, strategy..."
              disabled={loading}
              rows={1}
              className="w-full pl-4 pr-14 py-3 bg-transparent focus:outline-none resize-none text-sm disabled:opacity-50 text-white placeholder-white/30"
              style={{ minHeight: '52px', maxHeight: '150px' }}
            />
            <button
              onClick={() => sendMessage()}
              disabled={loading || !input.trim()}
              className="absolute right-3 bottom-3 p-2 bg-gradient-to-r from-indigo-600 to-purple-600 hover:opacity-90 text-white rounded-xl transition disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" /></svg>
            </button>
          </div>
        </div>
      </div>

      {/* Inline Styles for Futuristic Theme */}
      <style jsx global>{`
        @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600&display=swap');
        
        body { font-family: 'Plus Jakarta Sans', sans-serif; }
        h1, h2, h3, .font-bold { font-family: 'Space Grotesk', sans-serif; }
        
        .futuristic-content { line-height: 1.7; }
        .futuristic-content strong { color: #e0e7ff; font-weight: 600; }
        .futuristic-content em { color: #c7d2fe; font-style: italic; }
        
        .section-card {
          margin: 1.5rem 0;
          padding: 1.25rem 1.5rem;
          background: rgba(255, 255, 255, 0.03);
          border-radius: 12px;
          backdrop-filter: blur(10px);
        }
        .section-header {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          margin-bottom: 0.75rem;
        }
        .section-icon { font-size: 1.25rem; }
        .section-header h3 {
          font-family: 'Space Grotesk', sans-serif;
          font-size: 0.75rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.1em;
          color: rgba(255, 255, 255, 0.9);
        }
        
        .checklist-item, .numbered-item {
          margin: 0.5rem 0;
          padding-left: 1.5rem;
          position: relative;
          color: rgba(255, 255, 255, 0.8);
        }
        .checklist-item::before {
          content: '▸';
          position: absolute;
          left: 0;
          color: #6366f1;
        }
        .numbered-item::before {
          content: attr(data-index);
          position: absolute;
          left: 0;
          color: #8b5cf6;
          font-weight: 600;
        }
        
        /* Custom Scrollbar */
        ::-webkit-scrollbar { width: 6px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.1); border-radius: 3px; }
        ::-webkit-scrollbar-thumb:hover { background: rgba(255, 255, 255, 0.2); }
      `}</style>
    </div>
  );
}