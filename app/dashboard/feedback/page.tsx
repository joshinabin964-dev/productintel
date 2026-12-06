'use client';

import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';

const SENTIMENT_COLORS: Record<string, string> = {
  Angry: 'bg-red-100 text-red-700 border-red-200',
  Happy: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  Neutral: 'bg-slate-100 text-slate-700 border-slate-200',
  Confused: 'bg-amber-100 text-amber-700 border-amber-200',
};

const CATEGORY_ICONS: Record<string, string> = {
  Bug: '🐛',
  'Feature Request': '💡',
  Pricing: '💸',
  'UI/UX': '🎨',
  Other: '📝',
};

export default function FeedbackPage() {
  const [feedbacks, setFeedbacks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSimulating, setIsSimulating] = useState(false);
  const [productUrl, setProductUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState(''); // 🔥 NEW ERROR STATE

  useEffect(() => {
    const fetchData = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      
      const { data: onboarding } = await supabase.from('onboarding').select('product_url').eq('user_id', user.id).single();
      if (onboarding?.product_url) setProductUrl(onboarding.product_url);

      const res = await fetch('/api/feedback', { headers: { 'x-user-id': user.id } });
      const data = await res.json();
      if (res.ok) setFeedbacks(data.feedback);
      setLoading(false);
    };
    fetchData();
  }, []);

  const simulateFeedback = async () => {
    setIsSimulating(true);
    setErrorMsg(''); // Clear previous errors
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const fakeMessages = [
      "I can't find the export button anywhere!",
      "Your pricing is a bit high compared to competitors.",
      "Love the new dark mode, looks great!",
      "The checkout page keeps crashing on mobile.",
      "Can you add a Slack integration?"
    ];
    const randomMsg = fakeMessages[Math.floor(Math.random() * fakeMessages.length)];

    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: user.id,
          productUrl,
          visitorEmail: `test-user-${Math.floor(Math.random() * 100)}@example.com`,
          message: randomMsg
        })
      });
      
      const data = await res.json();
      
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save feedback');
      }

      if (data.data) {
        setFeedbacks(prev => [data.data, ...prev]);
      } else {
        throw new Error('Backend returned no data');
      }
    } catch (err: any) {
      // 🔥 SHOW THE ERROR ON SCREEN
      setErrorMsg(err.message || 'Unknown error occurred');
      console.error('Feedback Error:', err);
    } finally {
      setIsSimulating(false);
    }
  };

  if (loading) return <div className="p-8 text-center text-slate-500">Loading feedback...</div>;

  if (feedbacks.length === 0) {
    return (
      <div className="p-6 md:p-8 max-w-5xl mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">Feedback Hub</h1>
          <p className="text-slate-600 mt-1">AI-powered insights from your real users.</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center shadow-sm">
          <div className="flex flex-col items-center justify-center py-12">
            <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mb-4">
              <svg className="w-8 h-8 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
              </svg>
            </div>
            <h3 className="text-lg font-bold text-slate-900 mb-2">No feedback yet</h3>
            <p className="text-slate-600 text-sm text-center max-w-sm mb-6">Embed the widget on your site to start collecting AI-analyzed user feedback.</p>
            
            {errorMsg && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm font-medium max-w-md">
                ⚠️ Error: {errorMsg}
              </div>
            )}

            <button 
              onClick={simulateFeedback}
              disabled={isSimulating}
              className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-lg transition disabled:opacity-50 shadow-md"
            >
              {isSimulating ? '⚡ AI is analyzing...' : '⚡ Simulate User Feedback'}
            </button>
            
            {isSimulating && <div className="mt-4 text-xs text-indigo-600 font-medium animate-pulse">Sending to Groq for sentiment analysis...</div>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Feedback Hub</h1>
          <p className="text-slate-600 mt-1">AI-powered insights from your real users.</p>
        </div>
        <button 
          onClick={simulateFeedback}
          disabled={isSimulating}
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-lg transition disabled:opacity-50"
        >
          {isSimulating ? 'Analyzing...' : '⚡ Simulate Feedback'}
        </button>
      </div>

      {errorMsg && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm font-medium">
          ⚠️ Error: {errorMsg}
        </div>
      )}

      <div className="space-y-4">
        {feedbacks.map((fb) => (
          <div key={fb.id} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm hover:shadow-md transition">
            <div className="flex items-start justify-between mb-3">
              <div className="flex items-center gap-3">
                <div className="text-2xl">{CATEGORY_ICONS[fb.category] || '📝'}</div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className={`text-xs font-bold px-2 py-0.5 rounded border ${SENTIMENT_COLORS[fb.sentiment] || SENTIMENT_COLORS.Neutral}`}>
                      {fb.sentiment}
                    </span>
                    <span className="text-xs text-slate-500 font-medium">{fb.category}</span>
                  </div>
                  <div className="text-xs text-slate-400 mt-1">{fb.visitor_email || 'Anonymous'} • {new Date(fb.created_at).toLocaleDateString()}</div>
                </div>
              </div>
            </div>
            
            <p className="text-slate-800 font-medium mb-4 pl-10 border-l-2 border-slate-100 pl-4">"{fb.message}"</p>
            
            <div className="bg-emerald-50 border border-emerald-100 rounded-lg p-3 ml-10">
              <div className="text-[10px] uppercase tracking-wider font-bold text-emerald-700 mb-1">💡 AI Suggested Fix</div>
              <div className="text-sm text-emerald-900">{fb.ai_fix}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}