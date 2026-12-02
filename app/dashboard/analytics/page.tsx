'use client';

import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';
import EmptyState from '../../../components/EmptyState';

const PERSONA_DESCRIPTIONS: Record<string, string> = {
  impatient: 'High bounce rate. Clicks CTA immediately or leaves.',
  skimming: 'Scans headlines only. Low time on page.',
  explorer: 'Deep diver. Visits multiple pages and checks footer links.',
  nonNative: 'Reads slowly. Longer time on page, lower conversion.',
  keyboard: 'No mouse. Uses Tab/Enter only. Flags missing focus states.',
  beginner: 'On slow 3G. High latency between clicks.',
};

const PERSONA_COLORS: Record<string, string> = {
  impatient: 'bg-red-100 text-red-800 border-red-200',
  skimming: 'bg-orange-100 text-orange-800 border-orange-200',
  explorer: 'bg-blue-100 text-blue-800 border-blue-200',
  nonNative: 'bg-purple-100 text-purple-800 border-purple-200',
  keyboard: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  beginner: 'bg-yellow-100 text-yellow-800 border-yellow-200',
};

export default function Analytics() {
  const [loading, setLoading] = useState(true);
  const [personas, setPersonas] = useState<any[]>([]);

  useEffect(() => {
    const fetchPersonaData = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      try {
        const res = await fetch('/api/analytics/personas', {
          headers: { 'x-user-id': user.id }
        });
        const data = await res.json();
        if (res.ok) setPersonas(data.personas);
      } catch (err) {
        console.error('Failed to fetch persona data', err);
      } finally {
        setLoading(false);
      }
    };

    fetchPersonaData();
  }, []);

  if (loading) {
    return (
      <div className="p-6 md:p-8 max-w-7xl mx-auto">
        <div className="text-slate-500 font-medium">Loading analytics...</div>
      </div>
    );
  }

  if (personas.length === 0) {
    return (
      <div className="p-6 md:p-8 max-w-7xl mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-900">Analytics</h1>
          <p className="text-slate-600 mt-1">Track funnels, conversions, and user flows.</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl">
          <EmptyState
            iconPath="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
            title="No analytics data yet"
            message="Run a simulation in the Traffic Simulator to see how different user personas interact with your product."
            requirement="Requires simulated or real event data"
            actionLabel="Go to Simulator"
            actionHref="/dashboard/simulator"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Persona Analytics</h1>
        <p className="text-slate-600 mt-1">See how different user behaviors impact your conversion rates.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {personas.map((p) => (
          <div key={p.name} className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm hover:shadow-md transition">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-slate-900 capitalize">{p.name}</h3>
              <span className={`px-2 py-1 rounded text-[10px] font-bold uppercase border ${PERSONA_COLORS[p.name] || 'bg-slate-100 text-slate-800 border-slate-200'}`}>
                Persona
              </span>
            </div>
            
            <p className="text-xs text-slate-500 mb-6 h-8">
              {PERSONA_DESCRIPTIONS[p.name] || 'Simulated user behavior.'}
            </p>

            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-slate-600">Pageviews</span>
                  <span className="font-semibold text-slate-900">{p.pageviews.toLocaleString()}</span>
                </div>
                <div className="w-full bg-slate-100 rounded-full h-1.5">
                  <div className="bg-indigo-600 h-1.5 rounded-full" style={{ width: `${Math.min((p.pageviews / 1000) * 100, 100)}%` }}></div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mb-1">Conv. Rate</div>
                  <div className="text-xl font-bold text-emerald-600">{p.conversionRate}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mb-1">Top Source</div>
                  <div className="text-sm font-medium text-slate-900 truncate" title={p.topSource}>{p.topSource}</div>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}