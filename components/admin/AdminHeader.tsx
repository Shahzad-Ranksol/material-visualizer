import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { APP } from '../../apps';
import { signOut } from './adminAuth';

const TABS = [
  { to: '/admin/dashboard', label: 'Dashboard' },
  { to: '/admin/command-center', label: 'Live command center', live: true },
];

/** The admin pages' header: the wordmark, the two pages, Sign out. */
export const AdminHeader: React.FC = () => {
  const navigate = useNavigate();
  return (
    <header className="sticky top-0 z-30 border-b border-admin-line bg-admin-page/90 backdrop-blur">
      <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-4 px-4 py-3.5 sm:px-8">
        <div className="flex min-w-0 items-center gap-4 sm:gap-6">
          <div className="flex shrink-0 flex-col leading-none">
            <span className="font-serif text-[22px] font-semibold text-admin-ink">{APP.brand}</span>
            <span className="mt-1 text-[10px] font-medium uppercase tracking-[0.2em] text-admin-soft">{APP.product}</span>
          </div>
          <span className="hidden h-8 w-px bg-admin-line sm:block" />
          <nav className="flex gap-1 overflow-x-auto rounded-full border border-admin-line bg-admin-card p-[3px]" aria-label="Admin">
            {TABS.map((t) => (
              <NavLink
                key={t.to}
                to={t.to}
                className={({ isActive }) =>
                  `flex items-center gap-2 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[13px] font-semibold transition sm:px-3.5 ${isActive ? 'bg-admin-action text-admin-action-ink' : 'text-admin-soft hover:text-admin-ink'}`
                }
                data-testid={`admin-tab-${t.live ? 'live' : 'dashboard'}`}
              >
                {t.live && (
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full rounded-full bg-admin-live opacity-75 motion-safe:animate-ping" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-admin-live" />
                  </span>
                )}
                {t.live ? (
                  <>
                    <span className="sm:hidden">Live</span>
                    <span className="hidden sm:inline">{t.label}</span>
                  </>
                ) : (
                  t.label
                )}
              </NavLink>
            ))}
          </nav>
        </div>
        <button
          onClick={() => { signOut(); navigate('/admin', { replace: true }); }}
          className="flex shrink-0 items-center gap-2 rounded-full border border-admin-line px-4 py-2 text-[13px] font-medium text-admin-ink transition hover:border-admin-ink"
          data-testid="admin-signout"
        >
          <LogOut size={15} /> <span className="hidden sm:inline">Sign out</span>
        </button>
      </div>
    </header>
  );
};
