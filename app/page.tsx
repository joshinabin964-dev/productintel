'use client';

import Link from 'next/link';
import { useState } from 'react';

export default function Landing() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* NAV */}
      <nav className="sticky top-0 z-50 bg-white/80 backdrop-blur-md border-b border-slate-200/60">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-600 to-blue-600 flex items-center justify-center font-bold text-white text-sm">PI</div>
            <span className="font-semibold text-slate-900 tracking-tight">ProductIntel</span>
          </div>
          <div className="hidden md:flex items-center gap-8 text-sm text-slate-600">
            <a href="#product" className="hover:text-slate-900 transition">Product</a>
            <a href="#features" className="hover:text-slate-900 transition">Features</a>
            <a href="#how" className="hover:text-slate-900 transition">Resources</a>
            <a href="#pricing" className="hover:text-slate-900 transition">Pricing</a>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/auth/signin" className="hidden md:inline text-sm text-slate-600 hover:text-slate-900 transition">Sign in</Link>
            <Link href="/auth/signup" className="text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 px-4 py-2 rounded-lg transition">Get started</Link>
            <button onClick={() => setMobileOpen(!mobileOpen)} className="md:hidden p-2">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16"/></svg>
            </button>
          </div>
        </div>
        {mobileOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-6 py-4 space-y-3">
            <a href="#product" className="block text-slate-600">Product</a>
            <a href="#features" className="block text-slate-600">Features</a>
            <a href="#how" className="block text-slate-600">Resources</a>
            <a href="#pricing" className="block text-slate-600">Pricing</a>
            <Link href="/auth/signin" className="block text-slate-600">Sign in</Link>
          </div>
        )}
      </nav>

      {/* HERO */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-slate-50 to-white pointer-events-none" />
        <div className="relative max-w-7xl mx-auto px-6 pt-20 pb-24 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-50 border border-indigo-100 text-xs font-medium text-indigo-700 mb-6">
            <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-pulse" />
            Now in public beta
          </div>
          <h1 className="text-5xl md:text-7xl font-bold tracking-tight text-slate-900 leading-[1.05] mb-6">
            Stop guessing.<br />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-600 to-blue-600">Start understanding.</span>
          </h1>
          <p className="text-xl text-slate-600 max-w-2xl mx-auto mb-10 leading-relaxed">
            Discover what your customers actually want. Understand user behaviour, identify market opportunities, and make evidence-based product decisions.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link href="/auth/signup" className="w-full sm:w-auto text-base font-medium text-white bg-slate-900 hover:bg-slate-800 px-6 py-3 rounded-lg transition shadow-sm">
              Start for free
            </Link>
            <a href="#how" className="w-full sm:w-auto text-base font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 px-6 py-3 rounded-lg transition">
              Explore platform
            </a>
          </div>
          <p className="mt-4 text-xs text-slate-500">No credit card required · Free tier available</p>
        </div>

        {/* DASHBOARD PREVIEW */}
        <div className="relative max-w-6xl mx-auto px-6 pb-24">
          <div className="relative rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-200/50 overflow-hidden">
            <div className="absolute top-3 left-3 flex gap-1.5">
              <div className="w-3 h-3 rounded-full bg-slate-200" />
              <div className="w-3 h-3 rounded-full bg-slate-200" />
              <div className="w-3 h-3 rounded-full bg-slate-200" />
            </div>
            <div className="bg-slate-50 border-b border-slate-200 px-6 py-3 text-xs text-slate-500 font-mono">
              app.productintel.com/dashboard · <span className="text-amber-600 font-semibold">SAMPLE DATA — DEMONSTRATION ONLY</span>
            </div>
            <div className="p-8 grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { label: 'Users analysed', value: '12,847', change: '+12.4%' },
                { label: 'Returning users', value: '68%', change: '+3.1%' },
                { label: 'Feedback signals', value: '2,194', change: '+28%' },
                { label: 'Market opportunities', value: '7', change: 'New' },
              ].map((m) => (
                <div key={m.label} className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-xs text-slate-500 mb-1">{m.label}</div>
                  <div className="text-2xl font-semibold text-slate-900">{m.value}</div>
                  <div className="text-xs text-emerald-600 mt-1">{m.change}</div>
                </div>
              ))}
            </div>
            <div className="px-8 pb-8">
              <div className="bg-gradient-to-br from-indigo-50 to-blue-50 border border-indigo-100 rounded-lg p-5">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center flex-shrink-0">
                    <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">AI Insight · Opportunity detected: Automation</div>
                    <div className="text-sm text-slate-600 mt-1">Users are repeatedly requesting simpler automation workflows. Investigate this demand before prioritising development.</div>
                    <div className="flex items-center gap-3 mt-3 text-xs text-slate-500">
                      <span>Confidence: 87%</span>
                      <span>·</span>
                      <span>Based on 142 feedback signals</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* VALUE PROPS */}
      <section id="product" className="py-24 bg-slate-50 border-y border-slate-200">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-slate-900 mb-4">Everything you need to build what people actually want</h2>
            <p className="text-lg text-slate-600 max-w-2xl mx-auto">Three pillars of product intelligence, unified in one platform.</p>
          </div>
          <div className="grid md:grid-cols-3 gap-6">
            {[
              { num: '01', title: 'Understand', desc: 'Discover what users actually do inside your product through behavioural analytics and session intelligence.' },
              { num: '02', title: 'Discover', desc: 'Identify customer problems, unmet needs, and market opportunities hidden in your data.' },
              { num: '03', title: 'Improve', desc: 'Make smarter decisions based on real evidence, not assumptions or HiPPO opinions.' },
            ].map((v) => (
              <div key={v.num} className="bg-white border border-slate-200 rounded-xl p-8 hover:border-slate-300 transition">
                <div className="text-xs font-mono text-indigo-600 mb-3">{v.num}</div>
                <h3 className="text-xl font-semibold text-slate-900 mb-3">{v.title}</h3>
                <p className="text-slate-600 leading-relaxed">{v.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section id="features" className="py-24">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-slate-900 mb-4">A complete product intelligence stack</h2>
            <p className="text-lg text-slate-600">Eight modules. One source of truth.</p>
          </div>
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              'Product analytics',
              'Session recordings',
              'User feedback intelligence',
              'Market intelligence',
              'AI product analyst',
              'A/B testing',
              'Customer retention analysis',
              'Competitor research',
            ].map((f) => (
              <div key={f} className="border border-slate-200 rounded-lg p-5 hover:border-indigo-200 hover:bg-indigo-50/30 transition">
                <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center mb-3">
                  <div className="w-3 h-3 rounded-sm bg-indigo-600" />
                </div>
                <div className="font-medium text-slate-900">{f}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how" className="py-24 bg-slate-50 border-y border-slate-200">
        <div className="max-w-5xl mx-auto px-6">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-slate-900 mb-4">How it works</h2>
            <p className="text-lg text-slate-600">From connection to insight in five steps.</p>
          </div>
          <div className="space-y-4">
            {[
              { n: '01', t: 'Connect your product', d: 'Add a lightweight snippet or connect your existing analytics provider.' },
              { n: '02', t: 'Collect usage and feedback data', d: 'We capture behavioural events and customer signals with privacy-first tracking.' },
              { n: '03', t: 'Analyse behaviour and patterns', d: 'Our engine identifies trends, segments, and anomalies automatically.' },
              { n: '04', t: 'Receive AI-generated insights', d: 'Get evidence-based recommendations with confidence levels and supporting data.' },
              { n: '05', t: 'Improve based on evidence', d: 'Run experiments, ship changes, and measure impact — close the loop.' },
            ].map((s) => (
              <div key={s.n} className="flex gap-6 bg-white border border-slate-200 rounded-xl p-6">
                <div className="text-sm font-mono text-indigo-600 font-semibold w-8 flex-shrink-0">{s.n}</div>
                <div>
                  <div className="font-semibold text-slate-900 mb-1">{s.t}</div>
                  <div className="text-slate-600">{s.d}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* TRUST */}
      <section className="py-24">
        <div className="max-w-5xl mx-auto px-6 text-center">
          <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-slate-900 mb-4">Built on trust</h2>
          <p className="text-lg text-slate-600 mb-12">Your users' data deserves respect. Ours does too.</p>
          <div className="grid md:grid-cols-3 gap-6">
            {[
              { t: 'Privacy-first', d: 'GDPR and CCPA compliant. User consent baked in. No dark patterns.' },
              { t: 'Secure by default', d: 'SOC 2 Type II in progress. End-to-end encryption. Role-based access.' },
              { t: 'Transparent analytics', d: 'Every metric is auditable. Every insight cites its source data.' },
            ].map((t) => (
              <div key={t.t} className="border border-slate-200 rounded-xl p-6 text-left">
                <div className="font-semibold text-slate-900 mb-2">{t.t}</div>
                <div className="text-slate-600 text-sm">{t.d}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* PRICING */}
      <section id="pricing" className="py-24 bg-slate-50 border-y border-slate-200">
        <div className="max-w-6xl mx-auto px-6">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-slate-900 mb-4">Simple, honest pricing</h2>
            <p className="text-lg text-slate-600">Start free. Scale when you're ready.</p>
          </div>
          <div className="grid md:grid-cols-3 gap-6">
            {[
              { name: 'Free', price: '$0', period: 'forever', desc: 'For founders validating ideas.', features: ['Up to 100 monthly tracked users', 'Basic analytics', 'Feedback collection', 'AI Analyst (5 queries/mo)', 'Community support'], cta: 'Start free', highlight: false },
              { name: 'Pro', price: '$12', period: '/month', desc: 'For teams shipping real products.', features: ['Up to 10,000 monthly tracked users', 'Session recordings', 'Advanced segmentation', 'AI Analyst (unlimited)', 'A/B testing', 'Priority support'], cta: 'Start 14-day trial', highlight: true },
              { name: 'Business', price: '$39', period: '/month', desc: 'For companies with real data.', features: ['Up to 100,000 monthly tracked users', 'Market intelligence', 'Competitor analysis', 'Custom integrations', 'SSO & audit logs', 'Dedicated support'], cta: 'Contact sales', highlight: false },
            ].map((p) => (
              <div key={p.name} className={`rounded-2xl p-8 ${p.highlight ? 'bg-slate-900 text-white border-2 border-slate-900' : 'bg-white border border-slate-200'}`}>
                <div className={`text-sm font-medium mb-2 ${p.highlight ? 'text-indigo-300' : 'text-indigo-600'}`}>{p.name}</div>
                <div className="flex items-baseline gap-1 mb-2">
                  <div className="text-4xl font-bold">{p.price}</div>
                  <div className={`text-sm ${p.highlight ? 'text-slate-400' : 'text-slate-500'}`}>{p.period}</div>
                </div>
                <div className={`text-sm mb-6 ${p.highlight ? 'text-slate-300' : 'text-slate-600'}`}>{p.desc}</div>
                <ul className="space-y-3 mb-8">
                  {p.features.map((f) => (
                    <li key={f} className={`flex gap-2 text-sm ${p.highlight ? 'text-slate-200' : 'text-slate-700'}`}>
                      <svg className={`w-4 h-4 flex-shrink-0 mt-0.5 ${p.highlight ? 'text-indigo-400' : 'text-indigo-600'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7"/></svg>
                      {f}
                    </li>
                  ))}
                </ul>
                <Link href="/auth/signup" className={`block text-center font-medium py-2.5 rounded-lg transition ${p.highlight ? 'bg-white text-slate-900 hover:bg-slate-100' : 'bg-slate-900 text-white hover:bg-slate-800'}`}>
                  {p.cta}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FINAL CTA */}
      <section className="py-24">
        <div className="max-w-4xl mx-auto px-6 text-center">
          <h2 className="text-4xl md:text-5xl font-bold tracking-tight text-slate-900 mb-6">Build what people actually need.</h2>
          <p className="text-lg text-slate-600 mb-10">Join founders who stopped guessing and started understanding.</p>
          <Link href="/auth/signup" className="inline-block text-base font-medium text-white bg-slate-900 hover:bg-slate-800 px-8 py-3.5 rounded-lg transition shadow-sm">
            Start understanding your users
          </Link>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="border-t border-slate-200 py-12 bg-slate-50">
        <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded bg-gradient-to-br from-indigo-600 to-blue-600 flex items-center justify-center font-bold text-white text-xs">PI</div>
            <span className="text-sm font-semibold text-slate-900">ProductIntel</span>
          </div>
          <div className="text-xs text-slate-500">© 2026 ProductIntel. Don't build what you assume. Discover what they need.</div>
        </div>
      </footer>
    </div>
  );
}