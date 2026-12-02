'use client';

import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';

const PERSONA_INFO: Record<string, string> = {
  impatient: 'High bounce rate. Clicks CTA immediately or leaves within 2 seconds.',
  skimming: 'Scans headlines only. Low time on page, skips long text.',
  explorer: 'Deep diver. Visits 4+ pages, checks footer links (Privacy, Terms).',
  nonNative: 'Reads slowly. Longer time on page, lower conversion rate.',
  keyboard: 'No mouse. Uses Tab/Enter only. Flags missing focus states.',
  beginner: 'On slow 3G. High latency between clicks, easily confused.',
};

const PRESETS = {
  launch: { label: '🚀 Launch Check', values: { impatient: 40, skimming: 25, explorer: 15, nonNative: 10, keyboard: 5, beginner: 5 } },
  mobile: { label: '📱 Mobile-Heavy', values: { impatient: 35, skimming: 30, explorer: 10, nonNative: 10, keyboard: 5, beginner: 10 } },
  accessibility: { label: '♿ Accessibility Focus', values: { impatient: 10, skimming: 10, explorer: 20, nonNative: 15, keyboard: 25, beginner: 20 } },
};

const GOALS = [
  { id: 'signup', label: 'Sign Up' },
  { id: 'checkout', label: 'Complete Checkout' },
  { id: 'contact', label: 'Submit Contact Form' },
];

export default function SimulatorPage() {
  const [visitors, setVisitors] = useState(50);
  const [productUrl, setProductUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');
  const [selectedGoal, setSelectedGoal] = useState('signup');
  const [showWipeConfirm, setShowWipeConfirm] = useState(false);
  const [simulatedEventCount, setSimulatedEventCount] = useState(0);

  const [personas, setPersonas] = useState({
    impatient: 30,
    skimming: 25,
    explorer: 15,
    nonNative: 10,
    keyboard: 10,
    beginner: 10,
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

  const totalPercent = Object.values(personas).reduce((a, b) => a + b, 0);
  const isValid = totalPercent === 100 && productUrl && visitors >= 1 && visitors <= 5000;
  const estimatedTime = Math.ceil(visitors * 0.6);

  const handleSliderChange = (key: string, value: number) => {
    setPersonas(prev => ({ ...prev, [key]: value }));
  };

  const applyPreset = (presetKey: keyof typeof PRESETS) => {
    setPersonas(PRESETS[presetKey].values);
  };

  const autoBalance = () => {
    const keys = Object.keys(personas);
    const base = Math.floor(100 / keys.length);
    const remainder = 100 - (base * keys.length);
    const balanced: any = {};
    keys.forEach((k, i) => {
      balanced[k] = base + (i < remainder ? 1 : 0);
    });
    setPersonas(balanced);
  };

  const runSimulation = async () => {
    if (!isValid) return;

    setLoading(true);
    setStatus(`Running ${visitors} simulated user tests...`);

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not authenticated');

      const res = await fetch('/api/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: user.id,
          visitors,
          productUrl,
          personas,
          goal: selectedGoal,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setStatus(`✅ Complete! ${data.eventsGenerated} events generated. Check your Analytics dashboard to see what each persona did.`);
    } catch (err: any) {
      setStatus(`❌ Error: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const wipeSimulatedData = async () => {
    setLoading(true);
    setStatus('Wiping all simulated data...');

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not authenticated');

      const res = await fetch('/api/simulate/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: user.id }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setStatus(`✅ Wiped ${data.deleted} simulated events. Your dashboard is now clean.`);
      setShowWipeConfirm(false);
      setSimulatedEventCount(0);
    } catch (err: any) {
      setStatus(`❌ Error: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold text-slate-900 mb-2">Run Simulated User Tests</h1>
      <p className="text-slate-600 mb-8">Stress-test your product with different user behavior patterns before launch.</p>

      <div className={`mb-6 p-4 rounded-lg border ${productUrl ? 'bg-indigo-50 border-indigo-200' : 'bg-amber-50 border-amber-200'}`}>
        <div className="text-[10px] uppercase tracking-wider font-semibold mb-1 text-slate-500">Testing product</div>
        {productUrl ? (
          <div className="text-sm font-mono text-indigo-900 break-all">{productUrl}</div>
        ) : (
          <div className="text-sm text-amber-800 font-medium">⚠️ No product connected — add your product URL first.</div>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        {/* Goal Selection */}
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-3">What should users try to do?</label>
          <div className="grid grid-cols-3 gap-3">
            {GOALS.map(goal => (
              <button
                key={goal.id}
                onClick={() => setSelectedGoal(goal.id)}
                className={`px-4 py-2 rounded-lg border text-sm font-medium transition ${
                  selectedGoal === goal.id
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {goal.label}
              </button>
            ))}
          </div>
        </div>

        {/* Visitor Count */}
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-2">Number of Test Runs</label>
          <input
            type="number"
            min={1}
            max={5000}
            value={visitors}
            onChange={(e) => setVisitors(e.target.value === '' ? 0 : Number(e.target.value))}
            className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
          <div className="mt-2 text-xs text-slate-500">
            ⏱️ Estimated time: <span className="font-medium text-slate-700">{estimatedTime} seconds</span>
          </div>
        </div>

        {/* Persona Distribution */}
        <div className="border-t border-slate-200 pt-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-slate-900">User Behavior Mix</h3>
            <button
              onClick={autoBalance}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700 transition"
            >
              Auto-balance (equal split)
            </button>
          </div>

          {/* Presets */}
          <div className="flex gap-2 mb-6">
            {Object.entries(PRESETS).map(([key, preset]) => (
              <button
                key={key}
                onClick={() => applyPreset(key as keyof typeof PRESETS)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Sliders */}
          <div className="space-y-4">
            {Object.entries(personas).map(([key, value]) => (
              <div key={key}>
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-2">
                    <label className="text-sm font-medium text-slate-700 capitalize">
                      {key.replace(/([A-Z])/g, ' $1').trim()}
                    </label>
                    <div className="group relative">
                      <svg className="w-4 h-4 text-slate-400 cursor-help" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 p-2 bg-slate-900 text-white text-xs rounded-lg opacity-0 group-hover:opacity-100 transition pointer-events-none">
                        {PERSONA_INFO[key]}
                      </div>
                    </div>
                  </div>
                  <span className="text-sm font-mono text-slate-600">{value}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={value}
                  onChange={(e) => handleSliderChange(key, Number(e.target.value))}
                  className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                />
              </div>
            ))}
          </div>

          {/* Total Indicator */}
          <div className={`mt-4 p-3 rounded-lg border ${totalPercent === 100 ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'}`}>
            <div className="text-sm font-medium">
              Total: <span className={totalPercent === 100 ? 'text-emerald-700' : 'text-red-700'}>{totalPercent}%</span>
              {totalPercent === 100 ? ' ✓' : ` (must equal 100%)`}
            </div>
          </div>
        </div>

        <button
          onClick={runSimulation}
          disabled={loading || !isValid}
          className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-medium py-3 rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? 'Running tests...' : 'Run Simulation'}
        </button>

        {/* 🔥 Wipe Button */}
        <div className="border-t border-slate-200 pt-6">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-sm font-semibold text-slate-900">Danger Zone</h4>
              <p className="text-xs text-slate-500 mt-1">Remove all simulated data from your dashboard</p>
            </div>
            <button
              onClick={() => setShowWipeConfirm(true)}
              disabled={loading}
              className="px-4 py-2 bg-red-50 hover:bg-red-100 text-red-700 text-sm font-medium rounded-lg border border-red-200 transition disabled:opacity-50"
            >
              Wipe Simulated Data
            </button>
          </div>
        </div>

        {status && (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 whitespace-pre-wrap">
            {status}
          </div>
        )}
      </div>

      {/* 🔥 Confirmation Modal */}
      {showWipeConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl p-6 max-w-md w-full shadow-2xl">
            <h3 className="text-lg font-bold text-slate-900 mb-2">⚠️ Confirm Data Wipe</h3>
            <p className="text-sm text-slate-600 mb-6">
              This will permanently delete all simulated events from your dashboard. Real customer data will not be affected. This action cannot be undone.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setShowWipeConfirm(false)}
                className="flex-1 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-lg transition"
              >
                Cancel
              </button>
              <button
                onClick={wipeSimulatedData}
                disabled={loading}
                className="flex-1 px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-medium rounded-lg transition disabled:opacity-50"
              >
                {loading ? 'Wiping...' : 'Yes, Wipe Data'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}