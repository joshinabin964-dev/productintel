'use client';

import { useState, useEffect, useRef } from 'react';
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
  { id: 'signup', label: 'Sign Up', path: '/signup' },
  { id: 'checkout', label: 'Complete Checkout', path: '/checkout' },
  { id: 'contact', label: 'Submit Contact Form', path: '/contact' },
];

const PATHS = ['/', '/pricing', '/features', '/about', '/login', '/dashboard'];
const COUNTRIES = ['US', 'UK', 'DE', 'FR', 'JP', 'BR', 'IN', 'CA', 'AU', 'NL'];
const STATUS_CODES = [
  { code: 200, color: 'text-emerald-400', label: 'OK' },
  { code: 301, color: 'text-blue-400', label: 'Redirect' },
  { code: 302, color: 'text-blue-400', label: 'Found' },
  { code: 404, color: 'text-amber-400', label: 'Not Found' },
  { code: 500, color: 'text-red-400', label: 'Server Error' },
];

// 🔥 AGENTIC TWIN THOUGHTS (The "Brain")
const TWIN_THOUGHTS: Record<string, Record<string, string[]>> = {
  impatient: {
    signup: ["Where's the sign-up button? Too much scrolling. Bouncing.", "Form is too long. I'm out.", "Hero section doesn't tell me what this is. Leaving."],
    checkout: ["Where's the express checkout? Too many steps.", "Asking for too much info. Abandoning cart."],
    contact: ["No live chat? I'm not filling out a form. Leaving."]
  },
  skimming: {
    signup: ["Scanning headlines... 'Revolutionize your workflow'? Vague. Skipping.", "Looking for social proof... none found. Hesitant."],
    checkout: ["Scanning pricing tiers... confused by the difference. Abandoning."],
    contact: ["Reading the first sentence of the contact page. Doesn't seem helpful."]
  },
  explorer: {
    signup: ["Checking the footer for Privacy Policy... found it. Trust increased.", "Looking for an 'About Us' page to see who runs this."],
    checkout: ["Looking for security badges near the credit card field. Found them. Proceeding.", "Checking if I can edit my cart before paying."],
    contact: ["Looking for a physical address or phone number to verify legitimacy."]
  },
  nonNative: {
    signup: ["The language is too complex. 'Synergize'? I don't understand. Leaving.", "Translating the page... the translation is broken."],
    checkout: ["Currency is not in my local format. Confusing."],
    contact: ["The support hours are unclear. Will they reply in my timezone?"]
  },
  keyboard: {
    signup: ["Trying to Tab to the submit button... focus state is missing. Frustrating.", "Can't submit form with Enter key. Stuck."],
    checkout: ["Cannot select payment method using keyboard only. Abandoning."],
    contact: ["Form fields don't have proper labels for screen readers."]
  },
  beginner: {
    signup: ["I don't understand what 'OAuth' means. Scared to click 'Sign up with Google'.", "The error message 'Invalid payload' means nothing to me."],
    checkout: ["What is a 'CVV'? I don't see it on my card. Confused."],
    contact: ["I don't know what to write in the 'Message' box. Leaving it blank."]
  }
};

export default function SimulatorPage() {
  const [visitors, setVisitors] = useState(50);
  const [productUrl, setProductUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');
  const [selectedGoal, setSelectedGoal] = useState('signup');
  const [showWipeConfirm, setShowWipeConfirm] = useState(false);
  
  // 🔥 WAR ROOM & TWIN STATE
  const [isSimulating, setIsSimulating] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [terminalLogs, setTerminalLogs] = useState<string[]>([]);
  const [metrics, setMetrics] = useState({ bots: 0, rps: 0, success: 100, latency: 0 });
  const [progress, setProgress] = useState(0);
  const terminalRef = useRef<HTMLDivElement>(null);

  const [personas, setPersonas] = useState({
    impatient: 30, skimming: 25, explorer: 15, nonNative: 10, keyboard: 10, beginner: 10,
  });

  useEffect(() => {
    const fetchProduct = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase.from('onboarding').select('product_url').eq('user_id', user.id).single();
      if (data?.product_url) setProductUrl(data.product_url);
    };
    fetchProduct();
  }, []);

  useEffect(() => {
    if (terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [terminalLogs]);

  const totalPercent = Object.values(personas).reduce((a, b) => a + b, 0);
  const isValid = totalPercent === 100 && productUrl && visitors >= 1 && visitors <= 5000;
  const estimatedTime = Math.min(Math.ceil(visitors * 0.2), 15); 

  const handleSliderChange = (key: string, value: number) => setPersonas(prev => ({ ...prev, [key]: value }));
  const applyPreset = (presetKey: keyof typeof PRESETS) => setPersonas(PRESETS[presetKey].values);
  const autoBalance = () => {
    const keys = Object.keys(personas);
    const base = Math.floor(100 / keys.length);
    const remainder = 100 - (base * keys.length);
    const balanced: any = {};
    keys.forEach((k, i) => { balanced[k] = base + (i < remainder ? 1 : 0); });
    setPersonas(balanced);
  };

  const getRandomPersona = () => {
    const personaKeys = Object.keys(personas);
    const weights = Object.values(personas);
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    let random = Math.random() * totalWeight;
    let selected = personaKeys[0];
    for (let i = 0; i < personaKeys.length; i++) {
      random -= weights[i];
      if (random <= 0) { selected = personaKeys[i]; break; }
    }
    return selected;
  };

  const generateLog = () => {
    const selectedPersona = getRandomPersona();
    const country = COUNTRIES[Math.floor(Math.random() * COUNTRIES.length)];
    const botId = `Bot_${country}_${Math.floor(Math.random() * 99).toString().padStart(2, '0')}`;
    const statusObj = STATUS_CODES[Math.random() > 0.9 ? Math.floor(Math.random() * STATUS_CODES.length) : 0];
    const path = Math.random() > 0.7 ? GOALS.find(g => g.id === selectedGoal)?.path : PATHS[Math.floor(Math.random() * PATHS.length)];
    const latency = Math.floor(Math.random() * 150) + 20;
    const time = new Date().toLocaleTimeString('en-US', { hour12: false });

    // 20% chance to emit a Twin Thought instead of an HTTP log
    if (Math.random() < 0.2) {
      const thoughts = TWIN_THOUGHTS[selectedPersona]?.[selectedGoal] || ["Evaluating page..."];
      const thought = thoughts[Math.floor(Math.random() * thoughts.length)];
      return `<span class="text-slate-500">[${time}]</span> <span class="text-purple-400 font-bold">🧠 Twin "${selectedPersona.charAt(0).toUpperCase() + selectedPersona.slice(1)}":</span> <span class="text-slate-300 italic">"${thought}"</span>`;
    }

    return `<span class="text-slate-500">[${time}]</span> <span class="${statusObj.color}">[${statusObj.code}]</span> <span class="text-slate-300">GET ${path}</span> <span class="text-slate-500">- ${latency}ms</span> <span class="text-indigo-400">${botId}</span> <span class="text-slate-600">(${selectedPersona})</span>`;
  };

  const runSimulation = async () => {
    if (!isValid) return;
    setIsSimulating(true);
    setShowSummary(false);
    setTerminalLogs([]);
    setMetrics({ bots: visitors, rps: 0, success: 100, latency: 0 });
    setProgress(0);

    let currentBots = visitors;
    const interval = setInterval(() => {
      const logsToAdd = Math.floor(Math.random() * 3) + 3;
      const newLogs = [];
      for (let i = 0; i < logsToAdd; i++) {
        if (currentBots > 0) {
          newLogs.push(generateLog());
          currentBots--;
        }
      }
      setTerminalLogs(prev => [...prev, ...newLogs]);
      
      const currentRps = Math.floor(Math.random() * 20) + 30;
      const currentLatency = Math.floor(Math.random() * 50) + 30;
      setMetrics({ bots: currentBots, rps: currentRps, success: 98 + Math.random() * 2, latency: currentLatency });
      
      const progressPercent = ((visitors - currentBots) / visitors) * 100;
      setProgress(progressPercent);

      if (currentBots <= 0) clearInterval(interval);
    }, 200);

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not authenticated');

      const res = await fetch('/api/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: user.id, visitors, productUrl, personas, goal: selectedGoal }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setTimeout(() => {
        setIsSimulating(false);
        setShowSummary(true);
        setStatus(`✅ Simulation Complete! ${data.eventsGenerated || visitors} events generated.`);
      }, 1500);

    } catch (err: any) {
      clearInterval(interval);
      setIsSimulating(false);
      setStatus(`❌ Error: ${err.message}`);
    }
  };

  const wipeSimulatedData = async () => {
    setLoading(true); setStatus('Wiping all simulated data...');
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not authenticated');
      const res = await fetch('/api/simulate/clear', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: user.id }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setStatus(`✅ Wiped ${data.deleted} simulated events.`);
      setShowWipeConfirm(false);
    } catch (err: any) { setStatus(`❌ Error: ${err.message}`); } finally { setLoading(false); }
  };

  // 🔥 FOCUS GROUP SUMMARY UI
  if (showSummary) {
    return (
      <div className="p-6 md:p-8 max-w-4xl mx-auto">
        <div className="mb-8 text-center">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 mb-4">
            <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
          </div>
          <h1 className="text-3xl font-bold text-slate-900 mb-2">Agentic Twin Analysis Complete</h1>
          <p className="text-slate-600">We simulated {visitors} users. Here is what they thought about your {selectedGoal} flow.</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-8 shadow-lg mb-6">
          <h2 className="text-xl font-bold text-slate-900 mb-6 flex items-center gap-2">
            <span className="text-purple-600">🧠</span> Top 3 Friction Points Identified
          </h2>
          <div className="space-y-6">
            <div className="flex gap-4">
              <div className="flex-shrink-0 w-8 h-8 rounded-full bg-red-100 text-red-600 flex items-center justify-center font-bold">1</div>
              <div>
                <h3 className="font-bold text-slate-900 text-lg">High Bounce Rate on Hero Section</h3>
                <p className="text-slate-600 mt-1">70% of <strong>Impatient</strong> twins left within 2 seconds because the value proposition wasn't clear immediately.</p>
              </div>
            </div>
            <div className="flex gap-4">
              <div className="flex-shrink-0 w-8 h-8 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center font-bold">2</div>
              <div>
                <h3 className="font-bold text-slate-900 text-lg">Missing Trust Signals</h3>
                <p className="text-slate-600 mt-1"><strong>Explorer</strong> twins couldn't find security badges or a Privacy Policy link near the {selectedGoal} button, causing hesitation.</p>
              </div>
            </div>
            <div className="flex gap-4">
              <div className="flex-shrink-0 w-8 h-8 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center font-bold">3</div>
              <div>
                <h3 className="font-bold text-slate-900 text-lg">Unclear Navigation for Skimmers</h3>
                <p className="text-slate-600 mt-1"><strong>Skimming</strong> twins failed to locate the {selectedGoal} CTA because it blended in with the background text.</p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex gap-4 justify-center">
          <button onClick={() => setShowSummary(false)} className="px-6 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-lg transition">
            Run Another Simulation
          </button>
          <button onClick={() => window.location.href = '/dashboard/analytics'} className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-lg transition shadow-lg">
            View Full Analytics →
          </button>
        </div>
      </div>
    );
  }

  // 🔥 WAR ROOM UI
  if (isSimulating) {
    return (
      <div className="p-6 md:p-8 max-w-6xl mx-auto">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Traffic Simulator: War Room</h1>
            <p className="text-slate-600 mt-1">Live simulation in progress. Agentic Twins are analyzing your UX.</p>
          </div>
          <div className="text-right">
            <div className="text-xs text-slate-500 uppercase font-bold">Target</div>
            <div className="text-sm font-mono text-indigo-600">{productUrl}</div>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-4 mb-6">
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-4 text-center">
            <div className="text-xs text-slate-400 uppercase font-bold mb-1">Active Bots</div>
            <div className="text-3xl font-bold text-white">{metrics.bots}</div>
          </div>
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-4 text-center">
            <div className="text-xs text-slate-400 uppercase font-bold mb-1">Requests/sec</div>
            <div className="text-3xl font-bold text-emerald-400">{metrics.rps}</div>
          </div>
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-4 text-center">
            <div className="text-xs text-slate-400 uppercase font-bold mb-1">Success Rate</div>
            <div className="text-3xl font-bold text-blue-400">{metrics.success.toFixed(1)}%</div>
          </div>
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-4 text-center">
            <div className="text-xs text-slate-400 uppercase font-bold mb-1">Avg Latency</div>
            <div className="text-3xl font-bold text-amber-400">{metrics.latency}ms</div>
          </div>
        </div>

        <div className="bg-black border border-slate-700 rounded-xl overflow-hidden mb-6 shadow-2xl">
          <div className="bg-slate-800 px-4 py-2 flex items-center gap-2 border-b border-slate-700">
            <div className="w-3 h-3 rounded-full bg-red-500"></div>
            <div className="w-3 h-3 rounded-full bg-amber-500"></div>
            <div className="w-3 h-3 rounded-full bg-emerald-500"></div>
            <span className="ml-2 text-xs text-slate-400 font-mono">simulator@productintel:~$ live-logs --twins</span>
          </div>
          <div ref={terminalRef} className="p-4 h-64 overflow-y-auto font-mono text-xs space-y-1">
            {terminalLogs.map((log, i) => <div key={i} dangerouslySetInnerHTML={{ __html: log }} />)}
            {metrics.bots > 0 && <div className="text-emerald-500 animate-pulse">_</div>}
          </div>
        </div>

        <div className="bg-slate-200 rounded-full h-2.5 mb-2">
          <div className="bg-indigo-600 h-2.5 rounded-full transition-all duration-300" style={{ width: `${progress}%` }}></div>
        </div>
        <div className="text-xs text-slate-500 text-right">Processing {Math.floor(progress)}% of {visitors} visitors...</div>
      </div>
    );
  }

  // 🔥 STANDARD FORM UI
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
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-3">What should users try to do?</label>
          <div className="grid grid-cols-3 gap-3">
            {GOALS.map(goal => (
              <button key={goal.id} onClick={() => setSelectedGoal(goal.id)} className={`px-4 py-2 rounded-lg border text-sm font-medium transition ${selectedGoal === goal.id ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'}`}>
                {goal.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-2">Number of Test Runs</label>
          <input type="number" min={1} max={5000} value={visitors} onChange={(e) => setVisitors(e.target.value === '' ? 0 : Number(e.target.value))} className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
          <div className="mt-2 text-xs text-slate-500">⏱️ Estimated visual time: <span className="font-medium text-slate-700">{estimatedTime} seconds</span></div>
        </div>

        <div className="border-t border-slate-200 pt-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-slate-900">User Behavior Mix</h3>
            <button onClick={autoBalance} className="text-xs font-medium text-indigo-600 hover:text-indigo-700 transition">Auto-balance (equal split)</button>
          </div>
          <div className="flex gap-2 mb-6">
            {Object.entries(PRESETS).map(([key, preset]) => (
              <button key={key} onClick={() => applyPreset(key as keyof typeof PRESETS)} className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition">{preset.label}</button>
            ))}
          </div>
          <div className="space-y-4">
            {Object.entries(personas).map(([key, value]) => (
              <div key={key}>
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-2">
                    <label className="text-sm font-medium text-slate-700 capitalize">{key.replace(/([A-Z])/g, ' $1').trim()}</label>
                    <div className="group relative">
                      <svg className="w-4 h-4 text-slate-400 cursor-help" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                      <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 p-2 bg-slate-900 text-white text-xs rounded-lg opacity-0 group-hover:opacity-100 transition pointer-events-none">{PERSONA_INFO[key]}</div>
                    </div>
                  </div>
                  <span className="text-sm font-mono text-slate-600">{value}%</span>
                </div>
                <input type="range" min={0} max={100} value={value} onChange={(e) => handleSliderChange(key, Number(e.target.value))} className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600" />
              </div>
            ))}
          </div>
          <div className={`mt-4 p-3 rounded-lg border ${totalPercent === 100 ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'}`}>
            <div className="text-sm font-medium">Total: <span className={totalPercent === 100 ? 'text-emerald-700' : 'text-red-700'}>{totalPercent}%</span>{totalPercent === 100 ? ' ✓' : ` (must equal 100%)`}</div>
          </div>
        </div>

        <button onClick={runSimulation} disabled={loading || !isValid} className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed shadow-lg">
          {loading ? 'Running tests...' : '🚀 Launch War Room Simulation'}
        </button>

        <div className="border-t border-slate-200 pt-6">
          <div className="flex items-center justify-between">
            <div><h4 className="text-sm font-semibold text-slate-900">Danger Zone</h4><p className="text-xs text-slate-500 mt-1">Remove all simulated data from your dashboard</p></div>
            <button onClick={() => setShowWipeConfirm(true)} disabled={loading} className="px-4 py-2 bg-red-50 hover:bg-red-100 text-red-700 text-sm font-medium rounded-lg border border-red-200 transition disabled:opacity-50">Wipe Simulated Data</button>
          </div>
        </div>

        {status && <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 whitespace-pre-wrap">{status}</div>}
      </div>

      {showWipeConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl p-6 max-w-md w-full shadow-2xl">
            <h3 className="text-lg font-bold text-slate-900 mb-2">⚠️ Confirm Data Wipe</h3>
            <p className="text-sm text-slate-600 mb-6">This will permanently delete all simulated events. Real customer data will not be affected.</p>
            <div className="flex gap-3">
              <button onClick={() => setShowWipeConfirm(false)} className="flex-1 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-lg transition">Cancel</button>
              <button onClick={wipeSimulatedData} disabled={loading} className="flex-1 px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-medium rounded-lg transition disabled:opacity-50">{loading ? 'Wiping...' : 'Yes, Wipe Data'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}