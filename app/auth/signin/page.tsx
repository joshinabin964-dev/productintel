'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '../../../lib/supabaseClient';

export default function AuthPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'signup' | 'signin'>('signup');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [workspace, setWorkspace] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Best-effort: never let this block the redirect. Only uses columns we KNOW exist.
  const ensureProfile = async (userId: string, name: string) => {
    try {
      await supabase.from('profiles').upsert(
        { id: userId, name: name || null },
        { onConflict: 'id' }
      );
    } catch (e) {
      console.warn('profile upsert skipped:', e);
    }
  };

  const handleGoogle = async () => {
    setGoogleBusy(true); setError(null); setNotice(null);
    const { error: err } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (err) { setError(err.message); setGoogleBusy(false); }
    // on success Supabase redirects away; no further code runs
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null); setNotice(null);

    if (!email.trim()) { setError('Enter your email.'); return; }
    if (password.length < 6) { setError('Password must be at least 6 characters.'); return; }

    setBusy(true);
    try {
      if (mode === 'signup') {
        const { data, error: err } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { full_name: fullName.trim() || null } },
        });
        if (err) { setError(err.message); return; }

        // 🔥 THE FIX: two valid outcomes, neither should leave you stuck.
        if (data.session) {
          // Auto-login (confirmation OFF): make profile, then go in.
          await ensureProfile(data.user!.id, fullName.trim());
          router.push('/dashboard');
          router.refresh();
        } else {
          // Confirmation ON: user row is created, but no session yet.
          setNotice('Account created. Check your email to confirm, then sign in.');
        }
      } else {
        const { data, error: err } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (err) {
          setError(err.message === 'Invalid login credentials'
            ? 'Wrong email or password.' : err.message);
          return;
        }
        await ensureProfile(data.user!.id, data.user!.user_metadata?.full_name || '');
        router.push('/dashboard');
        router.refresh();
      }
    } catch (e: any) {
      setError(e?.message || 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex">
      {/* LEFT brand panel */}
      <div className="hidden lg:flex w-1/2 flex-col justify-between p-12 bg-gradient-to-br from-slate-50 to-indigo-50">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-600 to-blue-600 flex items-center justify-center font-bold text-white text-xs">PI</div>
          <span className="font-semibold text-slate-900">ProductIntel</span>
        </div>
        <div>
          <h1 className="text-4xl font-extrabold text-slate-900 leading-tight">
            Stop guessing.<br />Fix the 3 things that win clients.
          </h1>
          <p className="text-slate-600 mt-4">
            Free forever for up to 1,000 monthly tracked users.<br />No credit card required.
          </p>
        </div>
        <p className="text-xs text-slate-400">© 2026 ProductIntel</p>
      </div>

      {/* RIGHT form panel */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <Link href="/" className="text-sm text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 mb-8">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7"/></svg>
            Back to home
          </Link>

          <h2 className="text-2xl font-bold text-slate-900">
            {mode === 'signup' ? 'Create your account' : 'Sign in to your workspace'}
          </h2>
          <p className="text-slate-600 mt-1">
            {mode === 'signup' ? 'Start your free workspace in under a minute.' : 'Welcome back.'}
          </p>

          <button
            onClick={handleGoogle}
            disabled={googleBusy || busy}
            className="w-full mt-6 flex items-center justify-center gap-3 px-4 py-3 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 transition disabled:opacity-50"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>
            {googleBusy ? 'Redirecting...' : 'Continue with Google'}
          </button>

          <div className="flex items-center gap-3 my-6">
            <div className="flex-1 h-px bg-slate-200" />
            <span className="text-xs font-bold text-slate-400 uppercase">or continue with email</span>
            <div className="flex-1 h-px bg-slate-200" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <>
                <div>
                  <label className="text-xs font-bold text-slate-500">Full name</label>
                  <input value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Jane Doe"
                    className="w-full mt-1 px-4 py-3 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-500">Workspace name</label>
                  <input value={workspace} onChange={e => setWorkspace(e.target.value)} placeholder="Acme Inc"
                    className="w-full mt-1 px-4 py-3 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
                </div>
              </>
            )}
            <div>
              <label className="text-xs font-bold text-slate-500">Work email</label>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@company.com"
                className="w-full mt-1 px-4 py-3 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-500">Password</label>
              <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••"
                className="w-full mt-1 px-4 py-3 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20" />
            </div>

            {error && <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{error}</p>}
            {notice && <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-lg px-3 py-2">{notice}</p>}

            <button type="submit" disabled={busy}
              className="w-full px-4 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition disabled:opacity-50 shadow-lg">
              {busy ? 'Please wait...' : mode === 'signup' ? 'Create account' : 'Sign in'}
            </button>
          </form>

          <p className="text-sm text-slate-500 mt-6 text-center">
            {mode === 'signup' ? 'Already have an account? ' : "Don't have an account? "}
            <button onClick={() => { setMode(mode === 'signup' ? 'signin' : 'signup'); setError(null); setNotice(null); }}
              className="text-indigo-600 font-semibold hover:underline">
              {mode === 'signup' ? 'Sign in' : 'Create one'}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}