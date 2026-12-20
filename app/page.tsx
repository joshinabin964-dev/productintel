import Link from 'next/link';

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-white text-slate-900 antialiased selection:bg-indigo-100">
      {/* NAV */}
      <nav className="fixed top-0 left-0 right-0 z-50 bg-white/80 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 md:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-600 to-blue-600 flex items-center justify-center font-bold text-white text-sm shadow-sm">PI</div>
            <span className="font-bold text-lg tracking-tight text-slate-900">ProductIntel</span>
          </div>
          <div className="flex items-center gap-3 md:gap-4">
            <Link href="/auth/signin" className="text-sm font-medium text-slate-600 hover:text-slate-900 transition px-2 py-1">Sign In</Link>
            <Link href="/auth/signup" className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-lg transition shadow-sm">
              Get Started
            </Link>
          </div>
        </div>
      </nav>

      {/* HERO */}
      <section className="relative pt-28 md:pt-40 pb-16 md:pb-24 px-4 md:px-6 overflow-hidden bg-gradient-to-b from-slate-50 to-white">
        <div className="relative max-w-4xl mx-auto text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-indigo-50 border border-indigo-100 rounded-full text-[11px] md:text-xs text-indigo-700 font-medium mb-6 md:mb-8">
            <span className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
            Live MVP · Built for freelancers & agencies
          </div>
          <h1 className="text-4xl sm:text-5xl md:text-7xl font-bold tracking-tight leading-[1.1] md:leading-[1.05] mb-6 text-slate-900">
            Stop guessing.<br />
            <span className="bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-600 bg-clip-text text-transparent">
              Fix the 3 things that win clients.
            </span>
          </h1>
          <p className="text-lg md:text-xl text-slate-600 max-w-2xl mx-auto mb-8 md:mb-10 leading-relaxed">
            Most tools hand you hundreds of disconnected metrics. ProductIntel hands you <span className="text-slate-900 font-medium">3 proven fixes</span>, grounded in live data from the real site. No hallucinations. No fluff. Just the exact report you hand to a client.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 md:gap-4 justify-center">
            <Link href="/auth/signup" className="w-full sm:w-auto px-8 py-3.5 md:py-4 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl transition shadow-lg shadow-indigo-200 text-center">
              Start Free Audit →
            </Link>
            <a href="#features" className="w-full sm:w-auto px-8 py-3.5 md:py-4 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-semibold rounded-xl transition text-center">
              See how it works
            </a>
          </div>
        </div>
      </section>

      {/* PROBLEM / SOLUTION */}
      <section className="py-16 md:py-24 px-4 md:px-6 border-t border-slate-100 bg-white">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-12 md:mb-16">
            <h2 className="text-2xl md:text-4xl font-bold mb-4 text-slate-900">Data is easy. Decisions are hard.</h2>
            <p className="text-slate-600 text-base md:text-lg">You don't need more numbers. You need to know what to fix first.</p>
          </div>
          <div className="grid md:grid-cols-3 gap-4 md:gap-6">
            {[
              { title: 'Endless dashboards', desc: 'Hundreds of disconnected metrics with no clear next step — you spend hours interpreting instead of acting.', color: 'text-red-600', bg: 'bg-red-50 border-red-100' },
              { title: 'Generic advice', desc: 'AI tools that haven\'t seen your actual site give confident but useless suggestions.', color: 'text-amber-600', bg: 'bg-amber-50 border-amber-100' },
              { title: 'ProductIntel', desc: 'We scrape 5 live pages, cross-reference 4 sources, and hand you the exact copy to paste.', color: 'text-emerald-600', bg: 'bg-emerald-50 border-emerald-100' },
            ].map((item, i) => (
              <div key={i} className={`p-6 md:p-8 rounded-2xl border ${item.bg}`}>
                <div className={`text-lg font-bold mb-3 ${item.color}`}>{item.title}</div>
                <div className="text-slate-700 text-sm leading-relaxed">{item.desc}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section id="features" className="py-16 md:py-24 px-4 md:px-6 border-t border-slate-100 bg-slate-50">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-12 md:mb-16">
            <div className="text-[10px] md:text-xs font-mono text-indigo-600 mb-3 md:mb-4 tracking-widest font-bold">THE ENGINE</div>
            <h2 className="text-2xl md:text-4xl font-bold mb-4 text-slate-900">5 Sources. 1 Truth.</h2>
            <p className="text-slate-600 text-base md:text-lg max-w-2xl mx-auto">We don't guess. We correlate. If multiple sources agree, it's a real problem worth fixing.</p>
          </div>
          <div className="grid md:grid-cols-2 gap-4 md:gap-6">
            {[
              { icon: '🌐', title: 'Multi-Page Audit', desc: 'Reads Home, Pricing, About, and Features. Real performance, accessibility, and SEO data — not estimates.' },
              { icon: '🕵️', title: 'Competitor Spy', desc: 'Live web search plus deep crawl. Finds their gaps and the exact positioning you can own.' },
              { icon: '⭐', title: 'Review Analyzer', desc: 'Pulls real complaints from public review sites and forums to find the trust gap to exploit.' },
              { icon: '🧪', title: 'Audience Simulator', desc: 'Synthetic personas stress-test your site before a real customer ever sees it.' },
            ].map((f, i) => (
              <div key={i} className="bg-white border border-slate-200 rounded-2xl p-5 md:p-6 flex gap-4 hover:border-indigo-200 hover:shadow-md transition shadow-sm">
                <div className="text-3xl flex-shrink-0">{f.icon}</div>
                <div>
                  <div className="font-semibold text-slate-900 mb-1 text-base md:text-lg">{f.title}</div>
                  <div className="text-sm text-slate-600 leading-relaxed">{f.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* MOAT */}
      <section className="py-16 md:py-24 px-4 md:px-6 border-t border-slate-100 bg-white">
        <div className="max-w-4xl mx-auto text-center">
          <div className="text-[10px] md:text-xs font-mono text-indigo-600 mb-3 md:mb-4 tracking-widest font-bold">THE MOAT</div>
          <h2 className="text-2xl md:text-4xl font-bold mb-6 md:mb-8 text-slate-900">It can't lie.</h2>
          <p className="text-lg md:text-xl text-slate-600 leading-relaxed mb-8 md:mb-12">
            Every fix is grounded in a <span className="text-slate-900 font-medium">live scrape</span> of the actual page. Unknown facts stay as <span className="text-indigo-600 font-mono bg-indigo-50 px-2 py-1 rounded border border-indigo-100 text-sm md:text-base">[BRACKETED]</span> slots instead of invented numbers. No fake growth. No fake certifications. Just what's really on the site.
          </p>
          <Link href="/auth/signup" className="inline-block w-full sm:w-auto px-8 py-3.5 md:py-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition shadow-lg shadow-indigo-200">
            Try it free — no credit card
          </Link>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="py-8 md:py-12 px-4 md:px-6 border-t border-slate-200 bg-slate-50 text-center">
        <div className="flex items-center justify-center gap-2 mb-4">
          <div className="w-6 h-6 rounded bg-gradient-to-br from-indigo-600 to-blue-600 flex items-center justify-center font-bold text-white text-[10px]">PI</div>
          <span className="font-semibold text-slate-700">ProductIntel</span>
        </div>
        <p className="text-xs text-slate-500">Built for freelancers who ship. © 2026</p>
      </footer>
    </div>
  );
}