'use client';

import { useState } from 'react';
import { supabase } from '../../../lib/supabaseClient';

export default function SimulatorPage() {
  const [visitors, setVisitors] = useState(1000);
  const [conversionRate, setConversionRate] = useState(5);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');

  const runSimulation = async () => {
    setLoading(true);
    setStatus('Generating human behavior patterns...');
    
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not authenticated');

      const res = await fetch('/api/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          token: user.id, 
          visitors, 
          conversionRate,
          url: 'https://your-product.com' 
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setStatus(`✅ Success! Injected ${data.eventsGenerated} realistic events into your dashboard.`);
    } catch (err: any) {
      setStatus(`❌ Error: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold text-slate-900 mb-2">Beta Traffic Simulator</h1>
      <p className="text-slate-600 mb-8">Simulate realistic human traffic to test your analytics dashboard before launch.</p>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-2">Number of Visitors</label>
          <input 
            type="number" 
            value={visitors} 
            onChange={(e) => setVisitors(Number(e.target.value))}
            className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-2">Expected Conversion Rate (%)</label>
          <input 
            type="number" 
            value={conversionRate} 
            onChange={(e) => setConversionRate(Number(e.target.value))}
            className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <button 
          onClick={runSimulation}
          disabled={loading}
          className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-medium py-3 rounded-lg transition disabled:opacity-50"
        >
          {loading ? 'Simulating...' : 'Run Simulation'}
        </button>

        {status && (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700">
            {status}
          </div>
        )}
      </div>
    </div>
  );
}