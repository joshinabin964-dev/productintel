'use client';
import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';

const benchmarks = {
  saas: { conversion: '2.5%', churn: '5.2%', nps: '41', cac: '$395' },
  ecommerce: { conversion: '3.2%', churn: 'N/A', nps: '55', cac: '$45' },
  marketplace: { conversion: '1.8%', churn: '8.1%', nps: '38', cac: '$120' },
  content: { conversion: '0.8%', churn: '12%', nps: '32', cac: '$15' },
};

export default function MarketIntelligence() {
  const [category, setCategory] = useState('saas');
  const [productUrl, setProductUrl] = useState('');

  useEffect(() => {
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data } = await supabase.from('onboarding').select('product_url').eq('user_id', user.id).single();
        if (data) setProductUrl(data.product_url);
      }
    };
    load();
  }, []);

  const data = benchmarks[category as keyof typeof benchmarks];

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Market Intelligence</h1>
        <p className="text-slate-600 mt-1">
          {productUrl ? `Industry benchmarks for ${productUrl}` : 'Compare your metrics against industry standards.'}
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 mb-6">
        <label className="block text-sm font-medium text-slate-700 mb-2">Your Industry</label>
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full px-3.5 py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20">
          <option value="saas">SaaS / Software</option>
          <option value="ecommerce">E-commerce</option>
          <option value="marketplace">Marketplace</option>
          <option value="content">Content / Media</option>
        </select>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500 mb-1">Avg. Conversion Rate</div>
          <div className="text-2xl font-bold text-slate-900">{data.conversion}</div>
          <div className="text-xs text-slate-400 mt-1">Industry median</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500 mb-1">Monthly Churn</div>
          <div className="text-2xl font-bold text-slate-900">{data.churn}</div>
          <div className="text-xs text-slate-400 mt-1">Industry median</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500 mb-1">NPS Score</div>
          <div className="text-2xl font-bold text-slate-900">{data.nps}</div>
          <div className="text-xs text-slate-400 mt-1">Industry median</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500 mb-1">Avg. CAC</div>
          <div className="text-2xl font-bold text-slate-900">{data.cac}</div>
          <div className="text-xs text-slate-400 mt-1">Industry median</div>
        </div>
      </div>

      <div className="mt-6 bg-indigo-50 border border-indigo-100 rounded-xl p-5">
        <h3 className="font-semibold text-indigo-900 mb-2">How to use this data</h3>
        <p className="text-sm text-indigo-700">These are real industry benchmarks from public reports (OpenView, ProfitWell, Baymard). Once you have live data, we'll compare your actual metrics against these baselines to identify opportunities.</p>
      </div>
    </div>
  );
}