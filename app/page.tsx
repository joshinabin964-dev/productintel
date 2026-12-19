import Link from 'next/link';

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 antialiased selection:bg-indigo-500/30">
      {/* NAV */}
      <nav className="fixed top-0 left-0 right-0 z-50 backdrop-blur-xl bg-slate-950/80 border-b border-slate-800/50">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-blue-600 flex items-center justify-center font-bold text-white text-sm">PI</div>
            <span className="font-bold text-lg tracking-tight">ProductIntel</span>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/auth" className="text-sm font-medium text-slate-400 hover:text-white transition">Sign In</Link>
            <Link href="/auth" className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold rounded-lg transition shadow-lg shadow-indigo-900/20">
              Get Started Free
            </Link>
          </div>
        </div>
      </nav>

      {/* HERO */}
      <section className="relative pt-40 pb-24 px-6 overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-indigo-900/20 via-slate-950 to-slate-950" />
        <div className="relative max-w-4xl mx-auto text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-slate-900/50 border border-slate-800 rounded-full text-xs text-slate-400 mb-8">
            <span className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
            Live MVP · Built for freelancers & agencies
          </div>
          <h1 className="text-5xl md:text-7xl font-bold tracking-tight leading-[1.05] mb-6">
            Stop guessing.<br />
            <span className="bg-gradient-to-r from-indigo-400 via-blue-400 to-cyan-400 bg-clip-text text-transparent">
              Fix the 3 things that win clients.
            </span>
          </h1>
          <p className="text-xl text-slate-400 max-w-2xl mx-auto mb-10 leading-relaxed">
            SEMrush gives you 400 metrics. ProductIntel gives you <span className="text-white font-medium">3 proven fixes</span> grounded in live data. No hallucinations. No fluff. Just the exact PDF you send to charge $2,000.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link href="/auth" className="px-8 py-4 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl transition shadow-xl shadow-indigo-900/30">
              Start Free Audit →
            </Link>
            <a href="#features" className="px-8 py-4 bg-slate-900 hover:bg-slate-800 border border-slate-800 text-white font-semibold rounded-xl transition">
              See how it works
            </a>
          </div>
        </div>
      </section>

      {/* PROBLEM / SOLUTION */}
      <section className="py-24 px-6 border-t border-slate-900 bg-slate-950">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold mb-4">The old way is broken.</h2>
            <p className="text-slate-400 text-lg">You don't need more data. You need a decision.</p>
          </div>
          <div className="grid md:grid-cols-3 gap-6">
            {[
              { title: 'SEMrush / Ahrefs', desc: 'Dumps 400 disconnected metrics. You spend 12 hours figuring out what to fix.', color: 'text-red-400', bg: 'bg-red-950/20 border-red-900/30' },
              { title: 'Generic ChatGPT', desc: 'Hallucinates fake metrics. Tells you to "add a CTA" without seeing your site.', color: 'text-amber-400', bg: 'bg-amber-950/20 border-amber-900/30' },
              { title: 'ProductIntel', desc: 'Scrapes 5 live pages, cross-references 4 sources, and writes the exact copy to paste.', color: 'text-emerald-400', bg: 'bg-emerald-950/20 border-emerald-900/30' },
            ].map((item, i) => (
              <div key={i} className={`p-8 rounded-2xl border ${item.bg}`}>
                <div className={`text-lg font-bold mb-3 ${item.color}`}>{item.title}</div>
                <div className="text-slate-300 text-sm leading-relaxed">{item.desc}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section id="features" className="py-24 px-6 border-t border-slate-900">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-16">
            <div className="text-xs font-mono text-indigo-400 mb-4 tracking-widest">THE ENGINE</div>
            <h2 className="text-3xl md:text-4xl font-bold mb-4">5 Sources. 1 Truth.</h2>
            <p className="text-slate-400 text-lg max-w-2xl mx-auto">We don't guess. We correlate. If multiple sources agree, it's a real problem.</p>
          </div>
          <div className="grid md:grid-cols-2 gap-6">
            {[
              { icon: '🌐', title: 'Multi-Page Audit', desc: 'Scrapes Home, Pricing, About, Features. PageSpeed + Vision AI + Content analysis.' },
              { icon: '🕵️', title: 'Competitor Spy', desc: 'Live web search + Firecrawl. Finds their fatal flaws and pricing gaps.' },
              { icon: '⭐', title: 'Review Analyzer', desc: 'Pulls real complaints from Reddit/G2. Finds the exact positioning gap to exploit.' },
              { icon: '🧪', title: 'Audience Simulator', desc: 'Synthetic personas (Skeptical Investors, Boomers) stress-test your site before launch.' },
            ].map((f, i) => (
              <div key={i} className="bg-slate-900/50 border border-slate-800 rounded-2xl p-6 flex gap-4 hover:border-indigo-500/30 transition">
                <div className="text-3xl">{f.icon}</div>
                <div>
                  <div className="font-semibold text-white mb-1 text-lg">{f.title}</div>
                  <div className="text-sm text-slate-400 leading-relaxed">{f.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* MOAT */}
      <section className="py-24 px-6 border-t border-slate-900 bg-gradient-to-b from-slate-950 to-indigo-950/10">
        <div className="max-w-4xl mx-auto text-center">
          <div className="text-xs font-mono text-indigo-400 mb-4 tracking-widest">THE MOAT</div>
          <h2 className="text-3xl md:text-4xl font-bold mb-8">It can't lie.</h2>
          <p className="text-xl text-slate-400 leading-relaxed mb-12">
            Every fix is grounded in a <span className="text-white">live scrape</span> of the actual page. Unknown facts stay as <span className="text-white font-mono bg-slate-800 px-2 py-1 rounded">[BRACKETED]</span> slots instead of invented numbers. No fake "30% growth". No fake certifications.
          </p>
          <Link href="/auth" className="inline-block px-8 py-4 bg-white text-slate-950 font-bold rounded-xl hover:bg-slate-200 transition">
            Try it free — no credit card
          </Link>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="py-12 px-6 border-t border-slate-900 text-center">
        <div className="flex items-center justify-center gap-2 mb-4">
          <div className="w-6 h-6 rounded bg-gradient-to-br from-indigo-500 to-blue-600 flex items-center justify-center font-bold text-white text-[10px]">PI</div>
          <span className="font-semibold text-slate-400">ProductIntel</span>
        </div>
        <p className="text-xs text-slate-600">Built for freelancers who ship. © 2026</p>
      </footer>
    </div>
  );
}