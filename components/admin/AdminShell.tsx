import React, { Suspense, useLayoutEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { ADMIN, adminVars } from './adminTheme';

const VARS = { ...adminVars(ADMIN), colorScheme: ADMIN.scheme } as React.CSSProperties;

/** Around every admin page: its palette, also behind the page (the scrollbar's gutter, overscroll). */
export const AdminShell: React.FC = () => {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const { background, colorScheme } = root.style;
    root.style.background = ADMIN.css.page;
    root.style.colorScheme = ADMIN.scheme;
    return () => { root.style.background = background; root.style.colorScheme = colorScheme; };
  }, []);
  return (
    <div className="min-h-screen bg-admin-page text-admin-ink" style={VARS}>
      <Suspense fallback={null}>
        <Outlet />
      </Suspense>
    </div>
  );
};
