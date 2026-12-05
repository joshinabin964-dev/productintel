'use client';

import { useState } from 'react';
import { supabase } from '../../../lib/supabaseClient';

const INITIAL_INTEGRATIONS = [
  { id: 'gsc', name: 'Google Search Console', desc: 'Get real search queries, impressions, and clicks from Google.', status: 'Available', color: 'bg-blue-100 text-blue-700', icon: '🔍' },
  { id: 'slack', name: 'Slack', desc: 'Get notified when new feedback arrives', status: 'Available', color: 'bg-purple-100 text-purple-700', icon: '💬' },
  { id: 'zapier', name: 'Zapier', desc: 'Connect to 5,000+ apps', status: 'Available', color: 'bg-orange-100 text-orange-700', icon: '⚡' },
  { id: 'webhooks', name: 'Webhooks', desc: 'Send events to any URL', status: 'Available', color: 'bg-indigo-100 text-indigo-700', icon: '🔗' },
  { id: 'ga4', name: 'Google Analytics', desc: 'Import GA4 events', status: 'Coming Soon', color: 'bg-slate-100 text-slate-500', icon: '📊' },
  { id: 'segment', name: 'Segment', desc: 'Sync with your data warehouse', status: 'Coming Soon', color: 'bg-slate-100 text-slate-500', icon: '📦' },
];

export default function Integrations() {
  const [integrations, setIntegrations] = useState(INITIAL_INTEGRATIONS);
  const [connectingId, setConnectingId] = useState<string | null>(null);

  const handleConnect = async (id: string) => {
    setConnectingId(id);
    try {
      // 🔥 FIX: Get the current user's ID
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        alert('Please log in to connect integrations.');
        return;
      }

      // Call our API route and pass the User ID in the headers
      const res = await fetch(`/api/integrations/${id}/connect`, {
        headers: {
          'x-user-id': user.id
        }
      });
      
      const data = await res.json();
      
      if (res.ok && data.url) {
        // Redirect user to Google's secure login page
        window.location.href = data.url;
      } else {
        alert(data.error || 'Failed to connect');
      }
    } catch (err) {
      alert('Connection failed');
    } finally {
      setConnectingId(null);
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Integrations</h1>
        <p className="text-slate-600 mt-1">Connect ProductIntel to your existing tools and data sources.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {integrations.map((i) => (
          <div key={i.id} className="bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-300 transition">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <span className="text-xl">{i.icon}</span>
                <h3 className="font-semibold text-slate-900">{i.name}</h3>
              </div>
              <span className={`text-xs font-medium px-2 py-1 rounded ${i.color}`}>{i.status}</span>
            </div>
            <p className="text-sm text-slate-600 mb-4">{i.desc}</p>
            <button 
              onClick={() => handleConnect(i.id)}
              disabled={i.status !== 'Available' || connectingId === i.id} 
              className="w-full bg-slate-900 hover:bg-slate-800 disabled:bg-slate-100 disabled:text-slate-400 text-white text-sm font-medium py-2 rounded-lg transition flex items-center justify-center gap-2"
            >
              {connectingId === i.id ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  Connecting...
                </>
              ) : (
                i.status === 'Available' ? 'Connect' : 'Notify Me'
              )}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}