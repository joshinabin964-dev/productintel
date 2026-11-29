'use client';
import EmptyState from '../../../components/EmptyState';

export default function Analytics() {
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
          message="Funnels, conversion rates, and flow analysis require event data. Once the SDK is installed, we'll automatically track page views, clicks, and custom events to build your analytics dashboard."
          requirement="Requires the tracking SDK to be installed"
          actionLabel="Open AI Analyst"
          actionHref="/dashboard/ai-analyst"
        />
      </div>
    </div>
  );
}