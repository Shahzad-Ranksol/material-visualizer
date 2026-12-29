import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Intro } from './components/configurator/Intro';
import { Configurator } from './components/configurator/Configurator';
import { AdminShell } from './components/admin/AdminShell';
import { AdminLogin } from './components/admin/AdminLogin';
import { AdminDashboard } from './components/admin/AdminDashboard';
// The command center's page loads on its own (three.js), never in the customer pages' bundle
const CommandCenter = lazy(() => import('./components/admin/CommandCenter').then((m) => ({ default: m.CommandCenter })));
// Dev-only pages load lazily: in a production build `import.meta.env.DEV` is false, so they —
// and the analysis models they pull in — are left out of the bundle entirely
const ValidationApprovePage = import.meta.env.DEV ? lazy(() => import('./components/dev/ValidationApprovePage').then((m) => ({ default: m.ValidationApprovePage }))) : () => null;
const ValidationDashboardPage = import.meta.env.DEV ? lazy(() => import('./components/dev/ValidationDashboardPage').then((m) => ({ default: m.ValidationDashboardPage }))) : () => null;
const StyleLabPage = import.meta.env.DEV ? lazy(() => import('./components/dev/StyleLabPage').then((m) => ({ default: m.StyleLabPage }))) : () => null;
const SceneBakePage = import.meta.env.DEV ? lazy(() => import('./components/dev/SceneBakePage').then((m) => ({ default: m.SceneBakePage }))) : () => null;

// Old studio links (/studio?scene=…&look=…) open the configurator on the same look
const StudioRedirect = () => <Navigate to={`/design${useLocation().search}`} replace />;

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <BrowserRouter>
      <Suspense fallback={null}>
      <Routes>
        <Route path="/" element={<Intro />} />
        <Route path="/design" element={<Configurator />} />
        <Route path="/studio" element={<StudioRedirect />} />
        {/* Admin: a hard-coded sign-in, then the last 30 days (components/admin/) */}
        <Route element={<AdminShell />}>
          <Route path="/admin" element={<AdminLogin />} />
          <Route path="/admin/dashboard" element={<AdminDashboard />} />
          <Route path="/admin/command-center" element={<CommandCenter />} />
        </Route>
        <Route path="/admin/live" element={<Navigate to="/admin/command-center" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
        {/* Dev-server only: the validation set tools (validation/) */}
        {import.meta.env.DEV && <Route path="/dev/validation" element={<ValidationApprovePage />} />}
        {import.meta.env.DEV && <Route path="/dev/validation/results" element={<ValidationDashboardPage />} />}
        {/* Dev-server only: bakes the preset scenes' item masks (scenes/) */}
        {import.meta.env.DEV && <Route path="/dev/scenes" element={<SceneBakePage />} />}
        {/* Dev-server only: generates the AI design styles (scenes/styles.ts) */}
        {import.meta.env.DEV && <Route path="/dev/styles" element={<StyleLabPage />} />}
      </Routes>
      </Suspense>
    </BrowserRouter>
  </React.StrictMode>
);
