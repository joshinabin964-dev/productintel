'use client';

import { useState } from 'react';
import { supabase } from '../../../lib/supabaseClient';

const INITIAL_INTEGRATIONS = [
  { id: 'gsc', name: 'Google Search Console', desc: 'Get real search queries, impressions, and clicks from Google.', status: 'Coming Soon', color: 'bg-slate-100 text-slate-500', icon: '🔍' },
  { id: 'slack', name: 'Slack', desc: 'Get notified when new feedback arrives', status: 'Coming Soon', color: 'bg-slate-100 text-slate-500', icon: '💬' },
  { id: 'zapier', name: 'Zapier', desc: 'Connect to 5,000+ apps', status: 'Coming Soon', color: 'bg-slate-100 text-slate-500', icon: '⚡' },
  { id: 'webhooks', name: 'Webhooks', desc: 'Send events to any URL', status: 'Coming Soon', color: 'bg-slate-100 text-slate-500', icon: '🔗' },
  { id: 'ga4', name: 'Google Analytics', desc: 'Import GA4 events', status: 'Coming Soon', color: 'bg-slate-100 text-slate-500', icon: '📊' },
  { id: 'segment', name: 'Segment', desc: 'Sync with your data warehouse', status: 'Coming Soon', color: 'bg-slate-100 text-slate-500', icon: '📦' },
];

export default function Integrations() {
  const [integrations] = useState(INITIAL_INTEGRATIONS);

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Integrations</h1>
        <p className="text-slate-600 mt-1">Connect ProductIntel to your existing tools and data sources.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {integrations.map((i) => (
          <div key={i.id} className="bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-300 transition opacity-75">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <span className="text-xl">{i.icon}</span>
                <h3 className="font-semibold text-slate-900">{i.name}</h3>
              </div>
              <span className={`text-xs font-medium px-2 py-1 rounded ${i.color}`}>{i.status}</span>
            </div>
            <p className="text-sm text-slate-600 mb-4">{i.desc}</p>
            <button 
              disabled
              className="w-full bg-slate-100 text-slate-400 text-sm font-medium py-2 rounded-lg cursor-not-allowed"
            >
              Coming Soon
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}