import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Download, FileText, Palette, Share2, X } from 'lucide-react';
import { APP } from '../../apps';
import { APP_SCENES } from '../../scenes/appScenes';
import { STUDIO_MATERIALS } from '../../scenes/materials';
import { isSignedIn } from './adminAuth';
import { AdminHeader } from './AdminHeader';
import { dashboardFor } from './dashboardData';
import { PERIODS, applyEvent, initialState, randomEvent, worldNodes, type Catalogue, type FeedEvent, type LiveState, type Period, type WorldNode } from './liveData';
import type { World } from './commandWorld';

const num = new Intl.NumberFormat('en-US');
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const compactMoney = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 });

const glass = 'rounded-2xl border border-white/10 bg-[#1e2b29]/75 shadow-lg backdrop-blur-md xl:pointer-events-auto';

/** The app's designs, colours and prices, which the made-up live events are drawn from. */
function catalogue(): Catalogue {
  const collections = new Set(APP_SCENES.map((s) => s.collection ?? s.id));
  const colours: string[] = [];
  for (const m of STUDIO_MATERIALS) {
    if (collections.has(m.collection as never) && m.id !== 'kit-pure-white' && !colours.includes(m.name)) colours.push(m.name);
  }
  const prices = APP.pricing?.prices ?? {};
  return {
    app: APP.id,
    brand: APP.brand,
    designs: APP_SCENES.map((s) => {
      const cents = prices[s.id]?.['100m'];
      return { id: s.id, title: s.title, photo: s.thumbnail, perMetre: cents ? cents / 100 : undefined };
    }),
    colours: colours.slice(0, 8),
    averageJob: dashboardFor(APP.id).averageJob,
  };
}

const ago = (at: number, now: number) => {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 10) return 'just now';
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
};

const delta = (now: number, before: number) => (before ? ((now - before) / before) * 100 : null);

const spark = (values: number[]) => {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const step = 100 / (values.length - 1);
  return values.map((v, i) => `${(i * step).toFixed(2)},${(26 - (v / max) * 24).toFixed(2)}`).join(' ');
};

const EVENT_STYLE: Record<FeedEvent['kind'], { icon: React.ReactNode; verb: string; tone: string }> = {
  design: { icon: <Palette size={13} />, verb: 'Design finished', tone: 'bg-[#8fb3a1]/20 text-[#bfe0cf]' },
  quote: { icon: <FileText size={13} />, verb: 'Quote requested', tone: 'bg-[#c39553]/25 text-[#f0d6a8]' },
  download: { icon: <Download size={13} />, verb: 'Image downloaded', tone: 'bg-white/10 text-white/80' },
  share: { icon: <Share2 size={13} />, verb: 'Design shared', tone: 'bg-white/10 text-white/80' },
};

/** The live command center (/admin/live): a 3D world of the visualizer at work, with simulated data. */
export const CommandCenter: React.FC = () => {
  const cat = useMemo(catalogue, []);
  const [period, setPeriod] = useState<Period>('day');
  const [state, setState] = useState<LiveState>(() => initialState(cat, 'day'));
  const [now, setNow] = useState(Date.now());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [webgl, setWebgl] = useState(true);
  const sceneRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<World | null>(null);
  const periodLabel = PERIODS.find((p) => p.key === period)!.label.toLowerCase();
  const world = useMemo(() => worldNodes(cat, state, periodLabel), [cat, state, periodLabel]);
  const signedIn = isSignedIn();

  // A new made-up event every few seconds, and the clock for "2 min ago"
  useEffect(() => {
    let timer: number;
    const next = () => {
      timer = window.setTimeout(() => {
        setState((s) => applyEvent(cat, s, randomEvent(cat, Date.now())));
        next();
      }, 2500 + Math.random() * 3500);
    };
    next();
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => { window.clearTimeout(timer); window.clearInterval(clock); };
  }, [cat]);

  // The 3D world: three.js loads only here
  useEffect(() => {
    if (!signedIn || !sceneRef.current) return;
    let cancelled = false;
    import('./commandWorld').then(({ mountWorld }) => {
      if (cancelled || !sceneRef.current) return;
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const w = mountWorld(sceneRef.current, worldNodes(cat, state, periodLabel), { reducedMotion, onSelect: setSelectedId });
      if (!w) setWebgl(false);
      worldRef.current = w;
    });
    return () => { cancelled = true; worldRef.current?.dispose(); worldRef.current = null; };
    // mounted once; updates go through `update`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn]);

  useEffect(() => { worldRef.current?.update(world); }, [world]);

  const close = () => { setSelectedId(null); worldRef.current?.reset(); };
  const jump = (id: string) => { setSelectedId(id); worldRef.current?.focus(id); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!signedIn) return <Navigate to="/admin" replace />;

  const changePeriod = (p: Period) => {
    setPeriod(p);
    setState(initialState(cat, p));
  };

  const all: WorldNode[] = [world.hub, ...world.designs, ...world.regions, ...world.sources];
  const selected = selectedId ? all.find((n) => n.id === selectedId) : undefined;
  const prev = state.previous;
  const kpis = [
    { key: 'online', label: 'Online now', value: num.format(state.onlineNow), delta: null, spark: null, note: 'customers designing right now' },
    { key: 'visitors', label: 'Visitors', value: num.format(state.visitors), delta: delta(state.visitors, prev.visitors), spark: spark(state.spark.visitors), note: null },
    { key: 'designs', label: 'Designs finished', value: num.format(state.completed), delta: delta(state.completed, prev.completed), spark: spark(state.spark.completed), note: null },
    { key: 'quotes', label: 'Quote requests', value: num.format(state.quotes), delta: delta(state.quotes, prev.quotes), spark: spark(state.spark.quotes), note: null },
    { key: 'pipeline', label: 'Est. pipeline', value: compactMoney.format(state.pipeline), delta: delta(state.pipeline, prev.pipeline), spark: spark(state.spark.pipeline), note: null },
    { key: 'rate', label: 'Visitor → quote', value: `${((state.quotes / Math.max(1, state.visitors)) * 100).toFixed(1)}%`, delta: null, spark: null, note: `${num.format(state.downloads)} downloads · ${num.format(state.shares)} shares` },
  ];
  const colourRows = Object.entries(state.byColour).sort((a, b) => b[1] - a[1]);
  const colourMax = Math.max(1, ...colourRows.map((r) => r[1]));
  const inProgress = Math.max(0, state.started - state.completed);
  const left = Math.max(0, state.visitors - state.started);
  const funnel = [
    { key: 'finished', label: 'Finished', count: state.completed, fill: '#8fb3a1' },
    { key: 'progress', label: 'Mid-way', count: inProgress, fill: '#c39553' },
    { key: 'browsed', label: 'Just looked', count: left, fill: '#5e6a67' },
  ];
  const funnelTotal = funnel.reduce((s, f) => s + f.count, 0) || 1;

  return (
    <div className="min-h-screen bg-paper" data-testid="command-center">
      <AdminHeader />
      <main className="mx-auto max-w-[1400px] px-4 pb-12 pt-6 sm:px-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[12px] font-medium uppercase tracking-[0.18em] text-brass">Command center</p>
            <h1 className="mt-1.5 font-serif text-[30px] leading-tight text-spruce sm:text-[34px]">The visualizer, live</h1>
          </div>
          <span className="rounded-full border border-[#c39553]/40 bg-[#c39553]/10 px-3.5 py-2 text-[12px] font-medium text-[#7a5a2c]" data-testid="demo-badge">
            Demo · simulated data, for illustration only
          </span>
        </div>

        <div className="relative isolate overflow-hidden rounded-3xl bg-spruce text-white shadow-xl xl:h-[46rem]">
          {/* The world: fills the card on desktop with the panels floating over it */}
          <div className="relative h-[22rem] sm:h-[28rem] xl:absolute xl:inset-0 xl:h-auto">
            <div ref={sceneRef} className="absolute inset-0 cursor-grab active:cursor-grabbing" aria-hidden data-testid="world" />
            {!webgl && (
              <div className="absolute inset-0 grid place-items-center p-6 text-center">
                <p className="max-w-xs text-sm text-white/60">The 3D view needs WebGL, which this browser has turned off. All the numbers are still below.</p>
              </div>
            )}
            <div className="absolute left-1/2 top-3 z-10 flex -translate-x-1/2 items-center gap-2">
              <div className="flex rounded-full border border-white/10 bg-[#1e2b29]/75 p-1 text-xs backdrop-blur-md sm:text-sm">
                {PERIODS.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => changePeriod(p.key)}
                    aria-pressed={period === p.key}
                    className={`whitespace-nowrap rounded-full px-2.5 py-1 font-medium transition sm:px-3 ${period === p.key ? 'bg-[#c39553] text-white' : 'text-white/60 hover:text-white'}`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <span className="flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/10 bg-[#1e2b29]/75 px-2.5 py-1.5 text-xs text-white/70 backdrop-blur-md">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-[#5fae84] opacity-75 motion-safe:animate-ping" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-[#5fae84]" />
                </span>
                Live<span className="hidden sm:inline"> · {new Date(now).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
              </span>
            </div>
            <p className="pointer-events-none absolute bottom-3 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap text-xs text-white/50 sm:block">
              Drag to look around · click the showroom, a design, a van or a column
            </p>
          </div>

          {/* Floating panels */}
          <div className="relative grid gap-3 p-3 sm:grid-cols-2 sm:p-4 xl:pointer-events-none xl:absolute xl:inset-0 xl:grid-cols-[17rem_minmax(0,1fr)_18rem] xl:grid-rows-1">
            <div className="grid content-start gap-3 xl:col-start-1 xl:overflow-y-auto">
              <div className="grid grid-cols-2 gap-3">
                {kpis.map((k) => (
                  <div key={k.key} className={`${glass} p-3`} data-testid={`kpi-${k.key}`}>
                    <p className="text-[11px] text-white/60">{k.label}</p>
                    <p className="whitespace-nowrap text-[17px] font-semibold tabular-nums">{k.value}</p>
                    {k.delta !== null && (
                      <p className={`text-[11px] font-medium ${k.delta >= 0 ? 'text-[#8fd1ad]' : 'text-[#e79a7d]'}`}>
                        {k.delta >= 0 ? '▲ +' : '▼ '}{Math.abs(k.delta).toFixed(1)}%
                      </p>
                    )}
                    {k.spark && (
                      <svg viewBox="0 0 100 28" preserveAspectRatio="none" className="mt-1 h-6 w-full" aria-hidden>
                        <polyline points={k.spark} fill="none" stroke="#c39553" strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
                      </svg>
                    )}
                    {k.note && <p className="mt-1 text-[10.5px] leading-snug text-white/50">{k.note}</p>}
                  </div>
                ))}
              </div>
              <div className={`${glass} p-4`}>
                <p className="mb-3 text-sm font-semibold">Colours chosen</p>
                {colourRows.map(([label, count]) => (
                  <div key={label} className="mb-2.5 last:mb-0">
                    <div className="mb-1 flex justify-between gap-2 text-xs">
                      <span className="truncate">{label}</span>
                      <span className="whitespace-nowrap tabular-nums text-white/60">{num.format(count)}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10">
                      <div className="h-full rounded-full bg-[#c39553] transition-all duration-700" style={{ width: `${Math.max((count / colourMax) * 100, 1)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid content-start gap-3 xl:col-start-3 xl:overflow-y-auto">
              <div className={`${glass} p-4`}>
                <p className="mb-3 flex items-center justify-between text-sm font-semibold">
                  Live activity
                  <span className="text-xs font-normal text-white/50">as it happens</span>
                </p>
                <ul className="space-y-2 text-xs" data-testid="live-feed">
                  {state.feed.slice(0, 6).map((e) => {
                    const style = EVENT_STYLE[e.kind];
                    return (
                      <li key={e.key} className="flex animate-[pop-in_400ms_ease-out] items-start gap-2.5 border-b border-white/5 pb-2 last:border-0 last:pb-0">
                        <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${style.tone}`}>{style.icon}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{e.title}</span>
                          <span className="block truncate text-white/55">{style.verb}{e.detail ? ` · ${e.detail}` : ''}</span>
                          <span className="text-white/40">{e.region} · {ago(e.at, now)}</span>
                        </span>
                        {e.amount !== undefined && <span className="whitespace-nowrap font-medium tabular-nums text-[#f0d6a8]">{money.format(e.amount)}</span>}
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div className={`${glass} p-4`}>
                <p className="mb-3 flex items-center justify-between text-sm font-semibold">
                  Visitor journeys
                  <span className="text-xs font-normal text-white/50">{num.format(state.visitors)} visits</span>
                </p>
                <div className="flex h-2.5 w-full overflow-hidden rounded-full">
                  {funnel.map((f) => (
                    <span key={f.key} className="transition-all duration-700" style={{ width: `${(f.count / funnelTotal) * 100}%`, background: f.fill }} />
                  ))}
                </div>
                <ul className="mt-3 grid grid-cols-3 gap-2 text-xs">
                  {funnel.map((f) => (
                    <li key={f.key}>
                      <span className="flex items-center gap-1.5 text-white/60"><span className="h-2 w-2 rounded-full" style={{ background: f.fill }} />{f.label}</span>
                      <span className="text-base font-semibold tabular-nums">{num.format(f.count)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Live Stats drawer: whatever was clicked in the world */}
          {selected && (
            <div
              role="dialog"
              aria-label="Live stats"
              className="fixed inset-x-0 bottom-0 z-50 max-h-[70vh] animate-[pop-in_200ms_ease-out] overflow-y-auto rounded-t-3xl border border-white/10 bg-[#1e2b29]/95 p-5 pb-10 text-white shadow-2xl backdrop-blur-xl xl:absolute xl:inset-y-4 xl:left-auto xl:right-4 xl:z-20 xl:max-h-none xl:w-80 xl:rounded-2xl xl:pb-5"
              data-testid="live-stats"
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs uppercase tracking-wide text-[#c39553]">Live stats</p>
                  <p className="truncate font-serif text-xl font-semibold">{selected.label}</p>
                  <p className="text-sm text-white/60">{selected.sub}</p>
                </div>
                <button type="button" onClick={close} className="rounded-full bg-white/10 p-1.5 hover:bg-white/20" aria-label="Close">
                  <X size={16} />
                </button>
              </div>
              {selected.photo && <img src={selected.photo} alt={selected.label} className="mb-4 aspect-[4/3] w-full rounded-xl object-cover" />}
              <dl className="grid grid-cols-2 gap-2">
                {selected.stats.map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-white/5 p-3">
                    <dt className="text-xs text-white/60">{k}</dt>
                    <dd className="text-sm font-semibold tabular-nums">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>

        {/* Everything in the world, reachable without a mouse */}
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-spruce-soft">Jump to:</span>
          {all.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => jump(n.id)}
              className={`rounded-full border px-3 py-1 text-spruce transition hover:border-brass ${selectedId === n.id ? 'border-brass bg-white' : 'border-line bg-white/60'}`}
            >
              {{ hub: '🏠', design: '🖼️', region: '🚐', source: '📊' }[n.type]} {n.label}
            </button>
          ))}
        </div>
      </main>
    </div>
  );
};
