'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../lib/supabaseClient';

// --- REAL MATH: LEVENSHTEIN DISTANCE FOR DUPLICATE DETECTION ---
function levenshteinDistance(a: string, b: string): number {
  const matrix = [];
  for (let i = 0; i <= b.length; i++) matrix[i] = [i];
  for (let j = 0; j <= a.length; j++) matrix[0][j] = j;
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }
  return matrix[b.length][a.length];
}

function calculateSimilarity(a: string, b: string): number {
  if (a.length === 0 && b.length === 0) return 1;
  const distance = levenshteinDistance(a.toLowerCase(), b.toLowerCase());
  const maxLength = Math.max(a.length, b.length);
  return 1 - (distance / maxLength);
}

interface FeedbackItem {
  id: string;
  title: string;
  description: string;
  category: string;
  votes: number;
  status: string;
  created_at: string;
}

export default function FeedbackHub() {
  const [feedbackList, setFeedbackList] = useState<FeedbackItem[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Feature Request');
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState(false);
  const router = useRouter();

  // 1. Check Auth & Load Feedback from Supabase
  useEffect(() => {
    const fetchFeedback = async () => {
      // Check if user is authenticated in Supabase
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      
      if (authError || !user) {
        console.warn('User not authenticated in Supabase. Redirecting to signin.');
        setAuthError(true);
        setLoading(false);
        return;
      }

      const { data, error } = await supabase
        .from('feedback')
        .select('*')
        .order('votes', { ascending: false });

      if (error) {
        console.error('Error fetching feedback:', error.message || error);
      } else {
        setFeedbackList(data || []);
      }
      setLoading(false);
    };
    fetchFeedback();
  }, []);

  // 2. Real-time Duplicate Detection
  useEffect(() => {
    if (title.length < 5) {
      setDuplicateWarning(null);
      return;
    }
    const similar = feedbackList.find(item => calculateSimilarity(title, item.title) > 0.75);
    if (similar) {
      setDuplicateWarning(`⚠️ This is 75%+ similar to: "${similar.title}"`);
    } else {
      setDuplicateWarning(null);
    }
  }, [title, feedbackList]);

  // 3. Submit to Supabase
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || duplicateWarning) return;
    setSubmitting(true);

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      alert('Please sign in again to submit feedback.');
      setSubmitting(false);
      return;
    }

    const { data, error } = await supabase
      .from('feedback')
      .insert([{ 
        user_id: user.id, 
        title, 
        description, 
        category, 
        votes: 1, 
        status: 'New' 
      }])
      .select();

    if (error) {
      console.error('Error submitting:', error.message || error);
      alert('Failed to submit feedback: ' + (error.message || 'Unknown error'));
    } else if (data) {
      setFeedbackList(prev => [data[0], ...prev]);
      setTitle('');
      setDescription('');
    }
    setSubmitting(false);
  };

  // 4. Vote (Update in Supabase)
  const handleVote = async (id: string, currentVotes: number) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const { error } = await supabase
      .from('feedback')
      .update({ votes: currentVotes + 1 })
      .eq('id', id);

    if (!error) {
      setFeedbackList(prev => prev.map(item => 
        item.id === id ? { ...item, votes: currentVotes + 1 } : item
      ));
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'Planned': return 'bg-amber-100 text-amber-800 border-amber-200';
      case 'In Progress': return 'bg-blue-100 text-blue-800 border-blue-200';
      case 'Done': return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      default: return 'bg-slate-100 text-slate-800 border-slate-200';
    }
  };

  // Auth error state
  if (authError) {
    return (
      <div className="p-6 md:p-8 max-w-7xl mx-auto">
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-8 text-center">
          <h2 className="text-xl font-bold text-amber-900 mb-2">Session Expired</h2>
          <p className="text-amber-800 mb-4">Your Supabase session has expired. Please sign in again to access your feedback.</p>
          <button 
            onClick={() => router.push('/auth/signin')}
            className="bg-slate-900 hover:bg-slate-800 text-white font-medium px-6 py-2.5 rounded-lg transition"
          >
            Sign In
          </button>
        </div>
      </div>
    );
  }

  if (loading) return <div className="p-8 text-center text-slate-500">Loading feedback...</div>;

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">Feedback Hub</h1>
        <p className="text-slate-600 mt-1">Collect, categorize, and mathematically detect duplicate user feedback.</p>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Left Column: Submission Form */}
        <div className="lg:col-span-1">
          <div className="bg-white border border-slate-200 rounded-xl p-6 sticky top-24">
            <h2 className="font-semibold text-slate-900 mb-4">Submit Feedback</h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20">
                  <option>Feature Request</option>
                  <option>Bug Report</option>
                  <option>Suggestion</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Title</label>
                <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g., Add export to CSV" className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="Describe the need or issue..." className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 resize-none" />
              </div>
              
              {duplicateWarning && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
                  {duplicateWarning}
                </div>
              )}

              <button type="submit" disabled={!title.trim() || !!duplicateWarning || submitting} className="w-full bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium py-2 rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed">
                {submitting ? 'Submitting...' : 'Submit Feedback'}
              </button>
            </form>
          </div>
        </div>

        {/* Right Column: Feedback List */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between mb-2">
            <h2 className="font-semibold text-slate-900">All Feedback ({feedbackList.length})</h2>
            <span className="text-xs text-slate-500">Sorted by votes</span>
          </div>
          
          {feedbackList.length === 0 ? (
            <div className="bg-white border border-dashed border-slate-300 rounded-xl p-12 text-center text-slate-500">
              No feedback yet. Use the form to submit the first item.
            </div>
          ) : (
            feedbackList.map(item => (
              <div key={item.id} className="bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-300 transition">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${getStatusColor(item.status)}`}>
                        {item.status}
                      </span>
                      <span className="text-[10px] font-medium text-slate-500 uppercase tracking-wider">{item.category}</span>
                    </div>
                    <h3 className="font-semibold text-slate-900 mb-1">{item.title}</h3>
                    {item.description && <p className="text-sm text-slate-600">{item.description}</p>}
                  </div>
                  <button onClick={() => handleVote(item.id, item.votes)} className="flex flex-col items-center justify-center w-12 h-12 bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 rounded-lg transition group">
                    <svg className="w-4 h-4 text-slate-400 group-hover:text-indigo-600 mb-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 15l7-7 7 7"/></svg>
                    <span className="text-xs font-bold text-slate-700 group-hover:text-indigo-600">{item.votes}</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}