'use client';

import { useState, useEffect } from 'react';
import EmptyState from '../../../components/EmptyState';
import { supabase } from '../../../lib/supabaseClient';

export default function Audience() {
  const [productUrl, setProductUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data } = await supabase
          .from('onboarding')
          .select('product_url')
          .eq('user_id', user.id)
          .single();
        if (data) setProductUrl(data.product_url);
      }
      setLoading(false);
    };
    load();
  }, []);

  if (loading) return <div className="p-8 text-center text-slate-500">Loading...</div>;

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Audience</h1>
        <p className="text-slate-600 mt-1">
          {productUrl ? `Segments for ${productUrl}` : 'Understand who is using your product.'}
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl">
        <EmptyState
          iconPath="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"
          title="No audience data yet"
          message="Audience segments are built from real user events. Once your product sends its first tracked event, we will automatically group users by behavior, source, and lifecycle stage — no manual setup required."
          requirement="Requires the tracking SDK to be installed"
          actionLabel="Open AI Analyst"
          actionHref="/dashboard/ai-analyst"
        />
      </div>
    </div>
  );
}