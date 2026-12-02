'use client';

import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';

export default function SimulatorPage() {
  const [visitors, setVisitors] = useState(1000);
  const [conversionRate, setConversionRate] = useState(5);
  const [productUrl, setProductUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');

  // 🔥 Persona Distribution (Must equal 100%)
  const [personas, setPersonas] = useState({
    impatient: 30, // 30% Impatient Shoppers
    skimming: 25,  // 25% Skimming Laptop Users
    explorer: 15,  // 15% Persistent Explorers
    nonNative: 10, // 10% Non-Native English Readers
    keyboard: 10,  // 10% Keyboard-Only Users
    beginner: 10,  // 10% Beginners on 3G
  });

  useEffect(() => {
    const fetchProduct = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase
        .from('onboarding')
        .select('product_url')
        .eq('user_id', user.id)
        .single();
      if (data?.product_url) setProductUrl(data.product_url);
    };
    fetchProduct();
  }, []);

  const handlePersonaChange = (key: string, value: number) => {
    setPersonas(prev => ({ ...prev, [key]: value }));
  };

  const totalPersonaPercent = Object.values(personas).reduce((a, b) => a + b, 0);

  const runSimulation = async () => {
    if (!productUrl) {
      setStatus('❌ No product connected. Add your product URL in Settings/Integrations first.');
      return;
    }
    if (!Number.isFinite(visitors) || visitors < 1) {
      setStatus('❌ Enter a valid number of visitors (1 - 5000).');
      return;
    }
    if (totalPersonaPercent !== 100) {
      setStatus(`❌ Persona distribution must equal 100%. Currently: ${totalPersonaPercent}%`);
      return;
    }

    setLoading(true);
    setStatus('Generating human behavior patterns based on 6 Personas...');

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
          productUrl,
          personas, // 🔥 Send the persona mix to the engine
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setStatus(`✅ Success! Injected ${data.eventsGenerated} realistic events for ${productUrl} using your 6-Persona Engine.`);
    } catch (err: any) {
      setStatus(`❌ Error: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold text-slate-900 mb-2">Beta Traffic Simulator</h1>
      <p className="text-slate-600 mb-8">Simulate realistic human traffic using your 6-Persona Engine.</p>

      <div className={`mb-6 p-4 rounded-lg border ${productUrl ? 'bg-indigo-50 border-indigo-200' : 'bg-amber-50 border-amber-200'}`}>
        <div className="text-[10px] uppercase tracking-wider font-semibold mb-1 text-slate-500">Simulating traffic for</div>
        {productUrl ? (
          <div className="text-sm font-mono text-indigo-900 break-all">{productUrl}</div>
        ) : (
          <div className="text-sm text-amber-800 font-medium">⚠️ No product connected — add your product URL first.</div>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Number of Visitors</label>
            <input
              type="number"
              min={1}
              max={5000}
              value={visitors}
              onChange={(e) => setVisitors(e.target.value === '' ? 0 : Number(e.target.value))}
              className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Expected Conversion Rate (%)</label>
            <input
              type="number"
              min={0}
              max={100}
              value={conversionRate}
              onChange={(e) => setConversionRate(e.target.value === '' ? 0 : Number(e.target.value))}
              className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>
        </div>

        <div className="border-t border-slate-200 pt-6">
          <h3 className="text-lg font-semibold text-slate-900 mb-4">Persona Distribution (Total: {totalPersonaPercent}%)</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {Object.entries(personas).map(([key, value]) => (
              <div key={key}>
                <label className="block text-xs font-medium text-slate-600 mb-1 capitalize">{key.replace(/([A-Z])/g, ' $1').trim()} (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={value}
                  onChange={(e) => handlePersonaChange(key, Number(e.target.value))}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            ))}
          </div>
        </div>

        <button
          onClick={runSimulation}
          disabled={loading || !productUrl || totalPersonaPercent !== 100}
          className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-medium py-3 rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? 'Simulating...' : 'Run Simulation'}
        </button>

        {status && (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 whitespace-pre-wrap">
            {status}
          </div>
        )}
      </div>
    </div>
  );
}