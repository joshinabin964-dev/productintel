'use client';

import { useState, useEffect } from 'react';
import EmptyState from '../../../components/EmptyState';
import { supabase } from '../../../lib/supabaseClient';

export default function Audience() {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({ totalEvents: 0, uniquePages: 0, topReferrer: 'None' });

  const loadStats = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const { data: events } = await supabase
      .from('events')
      .select('url, referrer')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(100);

    if (events && events.length > 0) {
      const uniqueUrls = new Set(events.map(e => e.url).filter(Boolean)).size;
      const referrers = events.map(e => e.referrer).filter(r => r && r.trim() !== '');
      const topReferrer = referrers.length > 0 
        ? referrers.sort((a, b) => referrers.filter(v => v === a).length - referrers.filter(v => v === b).length).pop() 
        : 'Direct / None';

      setStats({ totalEvents: events.length, uniquePages: uniqueUrls, topReferrer: topReferrer || 'Direct / None' });
    } else {
      setStats({ totalEvents: 0, uniquePages: 0, topReferrer: 'None' });
    }
    setLoading(false);
  };

  useEffect(() => { loadStats(); }, []);

  if (loading) return <div className="p-8 text-center text-slate-500">Loading...</div>;

  if (stats.totalEvents === 0) {
    return (
      <div className="p-6 md:p-8 max-w-7xl mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">Audience</h1>
          <p className="text-slate-600 mt-1">Real-time user behavior tracking.</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl">
          <EmptyState
            iconPath="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"
            title="No audience data yet"
            message="The tracking SDK is installed. Navigate around your dashboard to generate your first real events."
            requirement="Waiting for first tracked event..."
            actionLabel="Open AI Analyst"
            actionHref="/dashboard/ai-analyst"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Audience</h1>
        <p className="text-slate-600 mt-1">Live telemetry from your workspace.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500 mb-1 uppercase font-semibold">Total Tracked Events</div>
          <div className="text-3xl font-bold text-slate-900">{stats.totalEvents}</div>
          <div className="text-xs text-emerald-600 mt-2 font-medium">● Live Data</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500 mb-1 uppercase font-semibold">Unique Pages Visited</div>
          <div className="text-3xl font-bold text-slate-900">{stats.uniquePages}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500 mb-1 uppercase font-semibold">Top Traffic Source</div>
          <div className="text-xl font-bold text-slate-900 truncate">{stats.topReferrer}</div>
        </div>
      </div>
    </div>
  );
}