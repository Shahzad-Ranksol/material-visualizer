import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { APP } from '../../apps';
import { checkLogin, isSignedIn, signIn } from './adminAuth';

/** The admin sign-in (/admin): username and password, then the dashboard. */
export const AdminLogin: React.FC = () => {
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');

  if (isSignedIn()) return <Navigate to="/admin/dashboard" replace />;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkLogin(username, password)) {
      setError('That username and password don’t match.');
      return;
    }
    signIn();
    navigate('/admin/dashboard', { replace: true });
  };

  const field =
    'mt-1.5 w-full rounded-lg border border-admin-line bg-admin-card px-3.5 py-2.5 text-[15px] text-admin-ink outline-none transition focus:border-admin-accent focus:ring-2 focus:ring-admin-accent/20';

  return (
    <main className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      {/* The brand's side: what the dashboard is for */}
      <section className="relative hidden overflow-hidden bg-admin-panel p-12 text-admin-panel-ink lg:flex lg:flex-col lg:justify-between">
        <div className="flex flex-col leading-none">
          <span className="font-serif text-[28px] font-semibold">{APP.brand}</span>
          <span className="mt-1.5 text-[11px] font-medium uppercase tracking-[0.2em] text-admin-panel-ink/60">{APP.product} · Visualizer</span>
        </div>
        <div className="max-w-md">
          <p className="text-[12px] font-medium uppercase tracking-[0.2em] text-admin-panel-accent">Business insights</p>
          <h1 className="mt-4 font-serif text-[40px] leading-[1.1]">See how your visualizer turns visitors into quotes.</h1>
          <p className="mt-5 text-[15px] leading-relaxed text-admin-panel-ink/70">
            Designs created, quotes requested and the pipeline they bring in, over the last 30 days.
          </p>
        </div>
        <p className="text-[12px] text-admin-panel-ink/40">© {new Date().getFullYear()} {APP.brand}</p>
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full border border-admin-panel-ink/10" />
        <div aria-hidden className="pointer-events-none absolute -bottom-32 -right-10 h-96 w-96 rounded-full border border-admin-accent/20" />
      </section>

      <section className="flex items-center justify-center px-6 py-16">
        <form onSubmit={submit} className="w-full max-w-sm" data-testid="admin-login">
          <div className="mb-8 flex flex-col leading-none lg:hidden">
            <span className="font-serif text-[24px] font-semibold text-admin-ink">{APP.brand}</span>
            <span className="mt-1 text-[10px] font-medium uppercase tracking-[0.2em] text-admin-soft">{APP.product}</span>
          </div>
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-admin-mist text-admin-accent">
            <Lock size={18} />
          </span>
          <h2 className="mt-5 font-serif text-[30px] text-admin-ink">Admin sign in</h2>
          <p className="mt-1.5 text-[14px] text-admin-soft">Enter your details to open the dashboard.</p>

          <label className="mt-8 block text-[13px] font-medium text-admin-ink">
            Username
            <input className={field} value={username} onChange={(e) => { setUsername(e.target.value); setError(''); }} autoComplete="username" autoFocus required data-testid="admin-username" />
          </label>
          <label className="mt-5 block text-[13px] font-medium text-admin-ink">
            Password
            <span className="relative block">
              <input className={`${field} pr-11`} type={show ? 'text' : 'password'} value={password} onChange={(e) => { setPassword(e.target.value); setError(''); }} autoComplete="current-password" required data-testid="admin-password" />
              <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute right-2 top-1/2 mt-[3px] -translate-y-1/2 rounded p-1.5 text-admin-soft hover:text-admin-ink">
                {show ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </span>
          </label>

          {error && (
            <p role="alert" className="mt-4 rounded-lg bg-admin-down-bg px-3.5 py-2.5 text-[13px] text-admin-down" data-testid="admin-error">
              {error}
            </p>
          )}

          <button type="submit" className="mt-7 w-full rounded-full bg-admin-action py-3 text-[14px] font-medium tracking-wide text-admin-action-ink transition hover:bg-admin-action-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent" data-testid="admin-submit">
            Sign in
          </button>
        </form>
      </section>
    </main>
  );
};
