'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../lib/supabaseClient';

export default function Onboarding() {
  const [step, setStep] = useState(1);
  const [url, setUrl] = useState('');
  const [industry, setIndustry] = useState('generic'); // 🔥 NEW
  const [objectives, setObjectives] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    const getUser = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        setUserId(user.id);
      } else {
        router.push('/auth/signin');
      }
    };
    getUser();
  }, []);

  const objectivesList = [
    { id: 'behaviour', label: 'User behaviour', desc: 'Understand how users navigate your product' },
    { id: 'feedback', label: 'Customer feedback', desc: 'Collect and analyse what users are saying' },
    { id: 'market', label: 'Market demand', desc: 'Identify unmet needs and opportunities' },
    { id: 'performance', label: 'Product performance', desc: 'Track key metrics and conversion' },
    { id: 'retention', label: 'Customer retention', desc: 'Reduce churn and increase loyalty' },
  ];

  const toggleObjective = (id: string) => {
    setObjectives(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const handleVerifyAndSave = async () => {
    if (!userId) return;
    setVerifying(true);

    try {
      await new Promise(resolve => setTimeout(resolve, 2000));

      // 🔥 Now sends industry to the backend
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, product_url: url, industry, objectives }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Failed to save');
      }

      const sessionStr = localStorage.getItem('pi_session');
      if (sessionStr) {
        const session = JSON.parse(sessionStr);
        localStorage.setItem('pi_session', JSON.stringify({ ...session, onboardingComplete: true }));
      }

      setVerifying(false);
      setStep(4);
    } catch (err: any) {
      console.error('Error saving onboarding:', err);
      setVerifying(false);
      alert(`Error: ${err.message}`);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="w-full max-w-2xl">
        <div className="flex items-center gap-2 mb-8">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-600 to-blue-600 flex items-center justify-center font-bold text-white text-sm">PI</div>
          <span className="font-semibold text-slate-900">ProductIntel</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
          <div className="flex gap-2 mb-8">
            {[1, 2, 3].map(n => (
              <div key={n} className={`h-1 flex-1 rounded-full ${n <= step ? 'bg-indigo-600' : 'bg-slate-200'}`} />
            ))}
          </div>

          {step === 1 && (
            <div>
              <h1 className="text-2xl font-bold text-slate-900 mb-2">Let's understand your product.</h1>
              <p className="text-slate-600 mb-6">Connect your product and start discovering what your customers need.</p>

              <label className="block text-sm font-medium text-slate-700 mb-1.5">Your product URL</label>
              <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://nabjo.com"
                className="w-full px-3.5 py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition mb-4" />

              {/* 🔥 NEW: Industry Dropdown */}
              <label className="block text-sm font-medium text-slate-700 mb-1.5">What industry is this website?</label>
              <select value={industry} onChange={(e) => setIndustry(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition bg-white mb-6">
                <option value="generic">Generic / Not sure</option>
                <option value="local">Local Service (Dentist, Plumber, Gym, Restaurant)</option>
                <option value="ecommerce">E-Commerce (Shopify, WooCommerce)</option>
                <option value="saas">SaaS / Tech / Software</option>
              </select>

              <button onClick={() => setStep(2)} disabled={!url} className="w-full bg-slate-900 hover:bg-slate-800 text-white font-medium py-2.5 rounded-lg transition disabled:opacity-50">Continue</button>
            </div>
          )}

          {step === 2 && (
            <div>
              <h1 className="text-2xl font-bold text-slate-900 mb-2">What do you want to understand?</h1>
              <p className="text-slate-600 mb-6">Select all that apply. You can change this later.</p>
              <div className="space-y-2 mb-6 max-h-60 overflow-y-auto">
                {objectivesList.map(o => (
                  <button key={o.id} onClick={() => toggleObjective(o.id)}
                    className={`w-full text-left p-4 rounded-lg border transition ${objectives.includes(o.id) ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 hover:border-slate-300'}`}>
                    <div className="font-medium text-slate-900">{o.label}</div>
                    <div className="text-sm text-slate-600">{o.desc}</div>
                  </button>
                ))}
              </div>
              <div className="flex gap-3">
                <button onClick={() => setStep(1)} className="flex-1 border border-slate-200 hover:bg-slate-50 text-slate-700 font-medium py-2.5 rounded-lg transition">Back</button>
                <button onClick={() => setStep(3)} disabled={objectives.length === 0} className="flex-1 bg-slate-900 hover:bg-slate-800 text-white font-medium py-2.5 rounded-lg transition disabled:opacity-50">Continue</button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div>
              <h1 className="text-2xl font-bold text-slate-900 mb-2">Verify Connection</h1>
              <p className="text-slate-600 mb-6">We are checking if <span className="font-mono text-indigo-600">{url}</span> is accessible and ready for analysis.</p>
              
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-6 text-center mb-6">
                {verifying ? (
                  <div className="flex flex-col items-center">
                    <div className="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin mb-3" />
                    <p className="text-sm text-slate-700 font-medium">Pinging server...</p>
                  </div>
                ) : (
                  <div className="flex flex-col items-center">
                    <div className="w-12 h-12 rounded-full bg-emerald-100 flex items-center justify-center mb-3">
                      <svg className="w-6 h-6 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7"/></svg>
                    </div>
                    <p className="text-sm text-slate-700 font-medium">Ready to connect</p>
                  </div>
                )}
              </div>

              <button onClick={handleVerifyAndSave} disabled={verifying}
                className="w-full bg-slate-900 hover:bg-slate-800 text-white font-medium py-2.5 rounded-lg transition disabled:opacity-50">
                {verifying ? 'Verifying...' : 'Connect Product'}
              </button>
            </div>
          )}

          {step === 4 && (
            <div className="text-center py-4">
              <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7"/></svg>
              </div>
              <h1 className="text-2xl font-bold text-slate-900 mb-2">Your workspace is ready.</h1>
              <p className="text-slate-600 mb-6">Your product has been connected. Insights will appear as data flows in.</p>
              <button onClick={() => router.push('/dashboard/overview')} className="w-full bg-slate-900 hover:bg-slate-800 text-white font-medium py-2.5 rounded-lg transition">Go to dashboard</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}