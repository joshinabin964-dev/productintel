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

export default function AIMarketStrategist() {
  const [messages, setMessages] = useState<any[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [projectId, setProjectId] = useState<string | null>(null); // Placeholder for project selection
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = async (text?: string) => {
    const msgText = text || input;
    if (!msgText.trim() || loading) return;
    
    const userMsg = { role: 'user', content: msgText };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    const { data: { user } } = await supabase.auth.getUser();
    try {
      const res = await fetch('/api/ai-strategist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-user-id': user!.id },
        body: JSON.stringify({ message: msgText, history: messages, projectId })
      });
      const data = await res.json();
      
      if (res.ok) {
        setMessages(prev => [...prev, { 
          role: 'assistant', 
          content: data.response,
          isLive: data.usedLiveScan,
          intent: data.intent
        }]);
      } else {
        setMessages(prev => [...prev, { role: 'assistant', content: `⚠️ Error: ${data.error}` }]);
      }
    } catch (err) {
      setMessages(prev => [...prev, { role: 'assistant', content: '⚠️ Network error. Please try again.' }]);
    } finally {
      setLoading(false);
    }
  };

  // Helper to render the Section 20 Framework beautifully
  const renderStructuredResponse = (content: string) => {
    const sections = [
      { header: '## 🧠 UNDERSTANDING', icon: '🧠' },
      { header: '## 📊 EVIDENCE', icon: '📊' },
      { header: '## 🔍 ANALYSIS', icon: '🔍' },
      { header: '## 💥 IMPACT', icon: '💥' },
      { header: '## 🚀 OPPORTUNITY', icon: '🚀' },
      { header: '## ⚠️ RISK', icon: '⚠️' },
      { header: '## ✅ RECOMMENDATION', icon: '✅' },
      { header: '## 🎯 PRIORITY', icon: '🎯' },
      { header: '## 🛠️ IMPLEMENTATION', icon: '🛠️' },
      { header: '## 📏 MEASUREMENT', icon: '📏' }
    ];

    let rendered = content;
    sections.forEach(sec => {
      const regex = new RegExp(sec.header.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
      rendered = rendered.replace(regex, `<div class="flex items-center gap-2 mt-6 mb-2 pb-2 border-b border-slate-200"><span class="text-xl">${sec.icon}</span><h3 class="font-bold text-slate-900 uppercase tracking-wide text-sm">${sec.header.replace('## ', '').replace(sec.icon + ' ', '')}</h3></div>`);
    });
    
    return <div className="prose prose-slate max-w-none prose-p:text-slate-700 prose-headings:mt-0 prose-headings:mb-2" dangerouslySetInnerHTML={{ __html: rendered.replace(/\n/g, '<br />') }} />;
  };

  return (
    <div className="flex flex-col h-[calc(100vh-80px)] p-6 max-w-5xl mx-auto bg-slate-50">
      {/* Header */}
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Market, Business & Website Intelligence AI</h1>
          <p className="text-slate-600 text-sm">Your intelligent partner for research, strategy, analysis, and growth.</p>
        </div>
        <div className="flex gap-2">
          <button className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition">📁 Upload Data</button>
          <button className="px-3 py-1.5 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition">📄 Export Report</button>
        </div>
      </div>

      {/* Chat Area */}
      <div className="flex-1 overflow-y-auto space-y-6 mb-6 pr-2 custom-scrollbar">
        {messages.length === 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-8">
            {SUGGESTED_ACTIONS.map((action, i) => (
              <button key={i} onClick={() => sendMessage(action)} className="text-left p-4 bg-white border border-slate-200 rounded-xl hover:border-indigo-300 hover:shadow-md transition group">
                <span className="text-sm font-medium text-slate-700 group-hover:text-indigo-700">{action}</span>
              </button>
            ))}
          </div>
        )}

        {messages.map((msg, i) => (
          <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] rounded-2xl p-5 shadow-sm ${
              msg.role === 'user' ? 'bg-indigo-600 text-white' : 'bg-white border border-slate-200'
            }`}>
              {msg.role === 'assistant' && msg.isLive && (
                <div className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-100 text-emerald-700 text-[10px] font-bold uppercase rounded-full mb-3">
                  🔍 Live Web Scan Active
                </div>
              )}
              {msg.role === 'assistant' ? renderStructuredResponse(msg.content) : (
                <div className="whitespace-pre-wrap text-sm leading-relaxed">{msg.content}</div>
              )}
            </div>
          </div>
        ))}
        
        {loading && (
          <div className="flex justify-start">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
              <div className="flex gap-1.5">
                <div className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce"></div>
                <div className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce delay-75"></div>
                <div className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce delay-150"></div>
              </div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <div className="relative bg-white border border-slate-200 rounded-2xl shadow-sm p-2">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }}}
          placeholder="Ask about markets, competitors, websites, strategy, or upload data..."
          disabled={loading}
          rows={1}
          className="w-full pl-4 pr-14 py-3 bg-transparent focus:outline-none resize-none text-sm disabled:opacity-50"
          style={{ minHeight: '52px', maxHeight: '150px' }}
        />
        <button
          onClick={() => sendMessage()}
          disabled={loading || !input.trim()}
          className="absolute right-3 bottom-3 p-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl transition disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" /></svg>
        </button>
      </div>
    </div>
  );
}