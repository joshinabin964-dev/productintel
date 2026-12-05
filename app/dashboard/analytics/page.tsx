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

const DEVICE_COLORS: Record<string, string> = {
  Desktop: '#4f46e5',
  Mobile: '#10b981',
  Tablet: '#f59e0b',
  Unknown: '#94a3b8',
};

// 🔥 SVG LINE/AREA CHART (Traffic Pulse)
function TrafficPulse({ data }: { data: { date: string; count: number }[] }) {
  if (data.length === 0) return <div className="text-sm text-slate-400 py-8 text-center">No traffic data</div>;
  const max = Math.max(...data.map(d => d.count), 1);
  const W = 100, H = 40;
  const points = data.map((d, i) => {
    const x = (i / (data.length - 1 || 1)) * W;
    const y = H - (d.count / max) * (H - 4) - 2;
    return `${x},${y}`;
  });
  const line = points.join(' ');
  const area = `0,${H} ${line} ${W},${H}`;
  const total = data.reduce((a, b) => a + b.count, 0);
  const last = data[data.length - 1]?.count ?? 0;
  const prev = data[data.length - 2]?.count ?? 0;
  const delta = prev > 0 ? ((last - prev) / prev) * 100 : 0;

  return (
    <div>
      <div className="flex items-end justify-between mb-3">
        <div>
          <div className="text-3xl font-bold text-slate-900">{total.toLocaleString()}</div>
          <div className="text-xs text-slate-500">events over 14 days</div>
        </div>
        {delta !== 0 && (
          <span className={`text-xs font-bold px-2 py-1 rounded ${delta >= 0 ? 'text-emerald-700 bg-emerald-50' : 'text-red-700 bg-red-50'}`}>
            {delta >= 0 ? '▲' : '▼'} {Math.abs(delta).toFixed(0)}%
          </span>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full h-24">
        <defs>
          <linearGradient id="pulseGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4f46e5" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#4f46e5" stopOpacity="0" />
          </linearGradient>
        </defs>
        <polygon points={area} fill="url(#pulseGrad)" />
        <polyline points={line} fill="none" stroke="#4f46e5" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

// 🔥 HORIZONTAL BAR LIST (Top Pages / Referrers)
function BarList({ items, unit = 'views' }: { items: { label: string; value: number }[]; unit?: string }) {
  if (items.length === 0) return <div className="text-sm text-slate-400 py-6 text-center">No data</div>;
  const max = Math.max(...items.map(i => i.value), 1);
  return (
    <div className="space-y-3">
      {items.map((it, idx) => (
        <div key={idx}>
          <div className="flex justify-between text-xs mb-1">
            <span className="text-slate-700 font-medium truncate max-w-[70%]" title={it.label}>{it.label}</span>
            <span className="text-slate-500 font-mono">{it.value}</span>
          </div>
          <div className="w-full bg-slate-100 rounded-full h-2">
            <div className="h-2 rounded-full bg-gradient-to-r from-indigo-500 to-indigo-600 transition-all" style={{ width: `${(it.value / max) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

// 🔥 SVG DONUT (Devices)
function DeviceDonut({ data }: { data: { name: string; count: number }[] }) {
  const total = data.reduce((a, b) => a + b.count, 0);
  if (total === 0) return <div className="text-sm text-slate-400 py-6 text-center">No device data</div>;
  const R = 15.915; // circumference ~100
  const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 42 42" className="w-28 h-28 -rotate-90">
        <circle cx="21" cy="21" r={R} fill="none" stroke="#f1f5f9" strokeWidth="5" />
        {data.map((d, i) => {
          const pct = (d.count / total) * 100;
          const dash = `${pct} ${100 - pct}`;
          const el = (
            <circle key={i} cx="21" cy="21" r={R} fill="none"
              stroke={DEVICE_COLORS[d.name] || '#94a3b8'} strokeWidth="5"
              strokeDasharray={dash} strokeDashoffset={-offset} strokeLinecap="butt" />
          );
          offset += pct;
          return el;
        })}
      </svg>
      <div className="space-y-1.5">
        {data.map((d, i) => (
          <div key={i} className="flex items-center gap-2 text-xs">
            <span className="w-2.5 h-2.5 rounded-full" style={{ background: DEVICE_COLORS[d.name] || '#94a3b8' }} />
            <span className="text-slate-700 font-medium">{d.name}</span>
            <span className="text-slate-400 ml-auto">{((d.count / total) * 100).toFixed(0)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Analytics() {
  const [loading, setLoading] = useState(true);
  const [personas, setPersonas] = useState<any[]>([]);
  const [traffic, setTraffic] = useState<any[]>([]);
  const [topPages, setTopPages] = useState<any[]>([]);
  const [devices, setDevices] = useState<any[]>([]);
  const [referrers, setReferrers] = useState<any[]>([]);

  useEffect(() => {
    const fetchData = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      try {
        const res = await fetch('/api/analytics/personas', { headers: { 'x-user-id': user.id } });
        const data = await res.json();
        if (res.ok) {
          setPersonas(data.personas || []);
          setTraffic(data.traffic || []);
          setTopPages(data.topPages || []);
          setDevices(data.devices || []);
          setReferrers(data.referrers || []);
        }
      } catch (err) {
        console.error('Failed to fetch analytics', err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  if (loading) {
    return <div className="p-6 md:p-8 max-w-7xl mx-auto"><div className="text-slate-500 font-medium">Loading analytics...</div></div>;
  }

  const hasAnyData = personas.length > 0 || traffic.some(t => t.count > 0);

  if (!hasAnyData) {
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

      {/* 🔥 COMMAND CENTER — 4 CHARTS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-4">Traffic Pulse</h3>
          <TrafficPulse data={traffic} />
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-4">Top Pages</h3>
          <BarList items={topPages.map(p => ({ label: p.path, value: p.views }))} />
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-4">Devices</h3>
          <DeviceDonut data={devices} />
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-4">Top Referrers</h3>
          <BarList items={referrers.map(r => ({ label: r.source, value: r.count }))} unit="hits" />
        </div>
      </div>

      {/* 🔥 PERSONA CARDS — UNCHANGED */}
      {personas.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {personas.map((p) => (
            <div key={p.name} className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm hover:shadow-md transition">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-slate-900 capitalize">{p.name}</h3>
                <span className={`px-2 py-1 rounded text-[10px] font-bold uppercase border ${PERSONA_COLORS[p.name] || 'bg-slate-100 text-slate-800 border-slate-200'}`}>
                  Persona
                </span>
              </div>
              <p className="text-xs text-slate-500 mb-6 h-8">{PERSONA_DESCRIPTIONS[p.name] || 'Simulated user behavior.'}</p>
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
      )}
    </div>
  );
}