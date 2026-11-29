'use client';

import { useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabaseClient';
import Link from 'next/link';

export default function Overview() {
  const [session, setSession] = useState<any>(null);
  const [onboarding, setOnboarding] = useState<any>(null);
  const [hour, setHour] = useState(new Date().getHours());
  const [feedbackCount, setFeedbackCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setHour(new Date().getHours());
    
    const loadData = async () => {
      // 1. Get User & Onboarding Data
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        // Fetch profile (name/workspace)
        const { data: profile } = await supabase
          .from('profiles')
          .select('name, workspace')
          .eq('id', user.id)
          .single();
        
        // Fetch onboarding (connected product)
        const { data: onboardData } = await supabase
          .from('onboarding')
          .select('product_url')
          .eq('user_id', user.id)
          .single();
        
        // Clean up the name (Capitalize first letter, fallback to 'there')
        let displayName = 'there';
        if (profile?.name) {
          displayName = profile.name.split(' ')[0]; // Just first name
        } else if (user.user_metadata?.full_name) {
          displayName = user.user_metadata.full_name.split(' ')[0];
        }

        setSession({ 
          name: displayName, 
          workspace: profile?.workspace || 'My Workspace' 
        });
        
        if (onboardData) {
          setOnboarding({ url: onboardData.product_url });
        }
      }

      // 2. Get REAL Feedback Count from Database
      const { count } = await supabase.from('feedback').select('*', { count: 'exact', head: true });
      setFeedbackCount(count || 0);
      
      setLoading(false);
    };
    loadData();
  }, []);

  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  if (loading) return <div className="p-8 text-center text-slate-500">Loading dashboard...</div>;

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between mb-8 gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {greeting}, {session?.name}.
          </h1>
          <p className="text-slate-600 mt-1">
            {onboarding?.url 
              ? `Tracking is active for ${onboarding.url}.` 
              : 'Let\'s get your first product connected.'}
          </p>
        </div>
        
        {/* If no product is connected, show a button */}
        {!onboarding?.url && (
          <Link href="/onboarding" className="bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium px-4 py-2 rounded-lg transition">
            + Connect Product
          </Link>
        )}
      </div>

      {/* Status Card */}
      <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-5 mb-8 flex items-start gap-4">
        <div className="w-10 h-10 rounded-lg bg-indigo-100 flex items-center justify-center flex-shrink-0">
          <svg className="w-5 h-5 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
        </div>
        <div>
          <h3 className="font-semibold text-indigo-900">
            {onboarding?.url ? 'Awaiting first tracking event' : 'No product connected yet'}
          </h3>
          <p className="text-sm text-indigo-700 mt-1">
            {onboarding?.url 
              ? `Your product is connected, but no analytics data has been received yet. Metrics below show 0 until tracking is configured. However, your Feedback Hub is live.`
              : `Connect your first product to start receiving analytics data. In the meantime, you can explore the Feedback Hub or run an AI Analysis.`}
          </p>
        </div>
      </div>

      {/* KPI Grid - HONEST NUMBERS */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        {[
          { label: 'Total registered users', value: '0' },
          { label: 'Daily active users', value: '0' },
          { label: 'Weekly active users', value: '0' },
          { label: 'Monthly active users', value: '0' },
          { label: 'Returning user %', value: '0%' },
          { label: 'Retention rate', value: '0%' },
          { label: 'Feedback submissions', value: feedbackCount.toString() },
          { label: 'Reported issues', value: '0' },
        ].map((k) => (
          <div key={k.label} className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs text-slate-500 mb-2">{k.label}</div>
            <div className="text-2xl font-bold text-slate-900">{k.value}</div>
            {k.label === 'Feedback submissions' && feedbackCount > 0 && (
              <div className="text-xs text-emerald-600 font-medium mt-2">● Live</div>
            )}
          </div>
        ))}
      </div>

      {/* Charts - Clean Empty State */}
      <div className="grid md:grid-cols-2 gap-6 mb-8">
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-semibold text-slate-900 mb-4">User activity</h3>
          <div className="h-48 flex items-center justify-center bg-slate-50 rounded-lg border border-dashed border-slate-200">
            <p className="text-sm text-slate-400">No data yet</p>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-semibold text-slate-900 mb-4">Retention trend</h3>
          <div className="h-48 flex items-center justify-center bg-slate-50 rounded-lg border border-dashed border-slate-200">
            <p className="text-sm text-slate-400">No data yet</p>
          </div>
        </div>
      </div>

      {/* Action Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h3 className="font-semibold text-slate-900 text-lg">Run your first AI Analysis</h3>
          <p className="text-sm text-slate-600 mt-1">While analytics data builds up, use the 1,000-Agent Engine to audit your connected product right now.</p>
        </div>
        <Link href="/dashboard/ai-analyst" className="bg-slate-900 hover:bg-slate-800 text-white font-medium px-6 py-2.5 rounded-lg transition whitespace-nowrap">
          Open AI Analyst
        </Link>
      </div>
    </div>
  );
}