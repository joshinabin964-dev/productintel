'use client';

const integrations = [
  { name: 'Slack', desc: 'Get notified when new feedback arrives', status: 'Available', color: 'bg-purple-100 text-purple-700' },
  { name: 'Zapier', desc: 'Connect to 5,000+ apps', status: 'Available', color: 'bg-orange-100 text-orange-700' },
  { name: 'Webhooks', desc: 'Send events to any URL', status: 'Available', color: 'bg-blue-100 text-blue-700' },
  { name: 'Google Analytics', desc: 'Import GA4 events', status: 'Coming Soon', color: 'bg-slate-100 text-slate-500' },
  { name: 'Segment', desc: 'Sync with your data warehouse', status: 'Coming Soon', color: 'bg-slate-100 text-slate-500' },
  { name: 'Mixpanel', desc: 'Import Mixpanel events', status: 'Coming Soon', color: 'bg-slate-100 text-slate-500' },
];

export default function Integrations() {
  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Integrations</h1>
        <p className="text-slate-600 mt-1">Connect ProductIntel to your existing tools.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {integrations.map((i) => (
          <div key={i.name} className="bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-300 transition">
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-semibold text-slate-900">{i.name}</h3>
              <span className={`text-xs font-medium px-2 py-1 rounded ${i.color}`}>{i.status}</span>
            </div>
            <p className="text-sm text-slate-600 mb-4">{i.desc}</p>
            <button disabled={i.status !== 'Available'} className="w-full bg-slate-900 hover:bg-slate-800 disabled:bg-slate-100 disabled:text-slate-400 text-white text-sm font-medium py-2 rounded-lg transition">
              {i.status === 'Available' ? 'Connect' : 'Notify Me'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}