'use client';
import EmptyState from '../../../components/EmptyState';

export default function SessionReplay() {
  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Session Replay</h1>
        <p className="text-slate-600 mt-1">Watch real user sessions and identify friction.</p>
      </div>
      <div className="bg-white border border-slate-200 rounded-xl">
        <EmptyState
          iconPath="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"
          title="No sessions recorded yet"
          message="Session replay captures mouse movements, clicks, and scrolls in real time. Install the SDK to start recording and replaying user sessions for UX analysis."
          requirement="Requires the tracking SDK to be installed"
          actionLabel="Open AI Analyst"
          actionHref="/dashboard/ai-analyst"
        />
      </div>
    </div>
  );
}