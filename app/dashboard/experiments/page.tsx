'use client';
import EmptyState from '../../../components/EmptyState';

export default function Experiments() {
  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Experiments</h1>
        <p className="text-slate-600 mt-1">Run A/B tests and measure impact.</p>
      </div>
      <div className="bg-white border border-slate-200 rounded-xl">
        <EmptyState
          iconPath="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z"
          title="No experiments running"
          message="A/B tests require tracked events to measure variant performance. Install the SDK to start running experiments with statistical significance."
          requirement="Requires the tracking SDK to be installed"
          actionLabel="Open AI Analyst"
          actionHref="/dashboard/ai-analyst"
        />
      </div>
    </div>
  );
}