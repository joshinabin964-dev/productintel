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
  const [projectId, setProjectId] = useState<string | null>(null);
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

  // 🔥 PROFESSIONAL MARKDOWN RENDERER
  const renderStructuredResponse = (content: string) => {
    // Define our Section 20 Framework mapping
    const sections = [
      { header: '## 🧠 UNDERSTANDING', title: 'Understanding', icon: '🧠', color: 'bg-blue-50 border-blue-200 text-blue-900' },
      { header: '## 📊 EVIDENCE', title: 'Evidence', icon: '📊', color: 'bg-slate-50 border-slate-200 text-slate-900' },
      { header: '## 🔍 ANALYSIS', title: 'Analysis', icon: '🔍', color: 'bg-indigo-50 border-indigo-200 text-indigo-900' },
      { header: '## 💥 IMPACT', title: 'Business Impact', icon: '💥', color: 'bg-red-50 border-red-200 text-red-900' },
      { header: '## 🚀 OPPORTUNITY', title: 'Opportunity', icon: '🚀', color: 'bg-emerald-50 border-emerald-200 text-emerald-900' },
      { header: '## ⚠️ RISK', title: 'Risk Assessment', icon: '⚠️', color: 'bg-amber-50 border-amber-200 text-amber-900' },
      { header: '## ✅ RECOMMENDATION', title: 'Recommendation', icon: '✅', color: 'bg-green-50 border-green-200 text-green-900' },
      { header: '## 🎯 PRIORITY', title: 'Priority Level', icon: '🎯', color: 'bg-purple-50 border-purple-200 text-purple-900' },
      { header: '## 🛠️ IMPLEMENTATION', title: 'Implementation Plan', icon: '🛠️', color: 'bg-orange-50 border-orange-200 text-orange-900' },
      { header: '## 📏 MEASUREMENT', title: 'Success Metrics', icon: '📏', color: 'bg-cyan-50 border-cyan-200 text-cyan-900' }
    ];

    let html = content;
    
    // Replace markdown headers with styled divs
    sections.forEach(sec => {
      const regex = new RegExp(sec.header.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
      html = html.replace(regex, `<div class="my-6 p-4 rounded-xl border ${sec.color}"><div class="flex items-center gap-2 mb-2"><span class="text-lg">${sec.icon}</span><h3 class="font-bold uppercase tracking-wider text-xs">${sec.title}</h3></div>`);
    });

    // Close all opened section divs (simple approach: add closing div before next section or end)
    // Note: This is a basic parser. For production, use a library like 'marked' + custom renderer.
    // For now, we'll just format the text between headers nicely.
    
    // Clean up bold/italic markdown
    html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\*(.*?)\*/g, '<em>$1</em>');
    html = html.replace(/^- (.*)/gm, '<li class="ml-4 list-disc marker:text-slate-400">$1</li>');
    html = html.replace(/^(\d+)\. (.*)/gm, '<li class="ml-4 list-decimal marker:text-slate-400">$2</li>');
    html = html.replace(/\n/g, '<br />');
    
    // Add closing tags for sections (hacky but works for this structure)
    html = html.replace(/<\/div><br \/><div class="my-6/g, '</div><div class="my-6');
    
    return <div className="prose prose-slate max-w-none prose-p:my-2 prose-li:my-1 prose-strong:text-slate-900" dangerouslySetInnerHTML={{ __html: html }} />;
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
          <button className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition flex items-center gap-1">
            <span>📁</span> Upload Data
          </button>
          <button className="px-3 py-1.5 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition flex items-center gap-1">
            <span>📄</span> Export Report
          </button>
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
            <div className={`max-w-[90%] rounded-2xl p-6 shadow-sm ${
              msg.role === 'user' ? 'bg-indigo-600 text-white' : 'bg-white border border-slate-200'
            }`}>
              {msg.role === 'assistant' && msg.isLive && (
                <div className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-100 text-emerald-700 text-[10px] font-bold uppercase rounded-full mb-4 tracking-wide">
                  🔍 Live Web Scan Active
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
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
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