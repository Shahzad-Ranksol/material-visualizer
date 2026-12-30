import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { APP } from '../../apps';
import { APP_SCENES } from '../../scenes/appScenes';
import { STUDIO_MATERIALS } from '../../scenes/materials';
import { isSignedIn } from './adminAuth';
import { AdminHeader } from './AdminHeader';
import { ADMIN } from './adminTheme';
import { dashboardFor } from './dashboardData';
import { FALLBACK_COLOURS, FALLBACK_DESIGNS, PERIODS, applyEvent, initialState, randomEvent, worldNodes, type Catalogue, type FeedEvent, type LiveState, type Period, type WorldNode } from './liveData';
import { pictureUrl } from './pictures';
import type { World } from './commandWorld';

const num = new Intl.NumberFormat('en-US');
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const cmoney = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 });

const glass = 'pointer-events-auto rounded-[18px] border border-admin-stage-ink/10 bg-admin-glass/75 shadow-[0_10px_30px_rgba(0,0,0,.25)] backdrop-blur-md';
const THINGS = { fencing: 'fences', kitchen: 'kitchens', bathroom: 'bathrooms', paint: 'rooms' } as const;

/** The app's designs, colours and prices, which the made-up events are drawn from. */
export function catalogue(): Catalogue {
  const collections = new Set<string>(APP_SCENES.map((s) => s.collection ?? s.id));
  if (!collections.size) collections.add(APP.id);
  const colours: string[] = [];
  for (const m of STUDIO_MATERIALS) {
    if (collections.has(m.collection as string) && m.id !== 'kit-pure-white' && !colours.includes(m.name)) colours.push(m.name);
  }
  const prices = APP.pricing?.prices ?? {};
  const designs = APP_SCENES.length
    ? APP_SCENES.map((s) => {
        const cents = prices[s.id]?.['100m'];
        return { id: s.id, title: s.title, photo: s.thumbnail, perMetre: cents ? cents / 100 : undefined };
      })
    : FALLBACK_DESIGNS[APP.id].map((title) => ({ id: title.toLowerCase().replace(/\W+/g, '-'), title }));
  return {
    app: APP.id,
    brand: APP.brand,
    things: THINGS[APP.id],
    hubName: `${APP.brand} ${APP.id === 'fencing' ? 'yard' : 'showroom'}`,
    designs,
    colours: (colours.length ? colours : FALLBACK_COLOURS[APP.id]).slice(0, 8),
    averageJob: dashboardFor(APP.id).averageJob,
    byMetre: APP.id === 'fencing',
  };
}

const ago = (at: number, now: number) => {
  const s = Math.round((now - at) / 1000);
  return s < 50 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
};

const sparkPoints = (values: number[]) => {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  return values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(2)},${(26 - (v / max) * 24).toFixed(2)}`).join(' ');
};

const TAGS: Record<FeedEvent['kind'], [string, string]> = {
  quote: ['Quote', 'bg-admin-gold/20 text-admin-gold'],
  design: ['Design', 'bg-admin-stage-ink/10 text-admin-stage-ink/90'],
  survey: ['Survey', 'bg-admin-live/20 text-admin-live'],
  snap: ['Snapshot', 'bg-admin-hot/20 text-admin-hot-soft'],
};

/** The live command center (/admin/command-center): a 3D world of the business at work, made-up data. */
export const CommandCenter: React.FC = () => {
  const cat = useMemo(catalogue, []);
  const [period, setPeriod] = useState<Period>('today');
  const [state, setState] = useState<LiveState>(() => initialState(cat));
  const [now, setNow] = useState(Date.now());
  const [fresh, setFresh] = useState<number | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [webgl, setWebgl] = useState(true);
  const sceneRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<World | null>(null);
  const world = useMemo(() => worldNodes(cat, state, period), [cat, state, period]);
  const signedIn = isSignedIn();

  // A made-up event every few seconds; a quote flies in from its source, a survey from its crew
  useEffect(() => {
    let timer: number;
    const next = () => {
      timer = window.setTimeout(() => {
        if (!document.hidden) {
          const e = randomEvent(cat, Date.now());
          setState((s) => applyEvent(s, e));
          setFresh(e.key);
          if (e.kind === 'quote') worldRef.current?.packet(e.sourceId);
          if (e.kind === 'survey') worldRef.current?.packet(e.crewId, ADMIN.chart.quoted);
        }
        next();
      }, 3500 + Math.random() * 3500);
    };
    next();
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => { window.clearTimeout(timer); window.clearInterval(clock); };
  }, [cat]);

  // The 3D world: three.js loads only on this page
  useEffect(() => {
    if (!signedIn || !sceneRef.current) return;
    let cancelled = false;
    import('./commandWorld').then(({ mountWorld }) => {
      if (cancelled || !sceneRef.current) return;
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const w = mountWorld(sceneRef.current, worldNodes(cat, state, period), { reducedMotion, yard: APP.id === 'fencing', onSelect: setSelectedId });
      if (!w) setWebgl(false);
      worldRef.current = w;
    });
    return () => { cancelled = true; worldRef.current?.dispose(); worldRef.current = null; };
    // mounted once; updates go through `update`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn]);

  useEffect(() => { worldRef.current?.update(world); }, [world]);

  const close = () => { setSelectedId(null); worldRef.current?.reset(); };
  const jump = (id: string) => {
    setSelectedId(id);
    worldRef.current?.focus(id);
    sceneRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!signedIn) return <Navigate to="/admin" replace />;

  const c = state.periods[period];
  const t = c.t;
  const pf = c.prevFactor;
  const sub = PERIODS.find((p) => p.key === period)!.sub;
  const kpis = [
    { label: 'On the visualizer now', value: num.format(state.onSite), delta: null, spark: null, note: `people designing ${APP.id === 'fencing' ? 'a fence' : APP.id === 'paint' ? 'a room' : `a ${APP.id}`} right now` },
    { label: `${cat.things.charAt(0).toUpperCase()}${cat.things.slice(1)} designed`, value: num.format(t.completed), delta: 1 / pf - 1 + 0.02, spark: c.spark.designs, note: null },
    { label: 'Quote requests', value: num.format(t.quotes), delta: 1 / pf - 1, spark: c.spark.quotes, note: null },
    { label: 'Est. pipeline', value: cmoney.format(t.quotes * cat.averageJob), delta: 1 / pf - 1, spark: c.spark.quotes, note: `at ${money.format(cat.averageJob)} a job` },
  ];
  const quoteRows = cat.designs.map((d) => ({ label: d.title, count: c.designQuotes[d.id] ?? 0 })).sort((a, b) => b.count - a.count).slice(0, 8);
  const quoteMax = Math.max(1, ...quoteRows.map((r) => r.count));
  const booked = t.surveys;
  const measured = Math.round(booked * 0.62);
  const quoted = Math.round(booked * 0.41);
  const surveys: [string, number, string][] = [['Booked', booked - measured, ADMIN.chart.booked], ['Measured', measured - quoted, ADMIN.chart.measured], ['Quoted', quoted, ADMIN.chart.quoted]];
  const all: WorldNode[] = [world.hub, ...world.designs, ...world.crews, ...world.sources];
  const selected = selectedId ? all.find((n) => n.id === selectedId) : undefined;
  const selectedPic = selected ? pictureUrl(selected, 128) : undefined;

  return (
    <div className="min-h-screen bg-admin-page" data-testid="command-center">
      <AdminHeader />
      <main className="mx-auto max-w-[1500px] px-3.5 pb-12 pt-6 sm:px-8">
        <div className="mb-[18px]">
          <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-admin-accent">Live command center</p>
          <h1 className="mt-1.5 font-serif text-[28px] leading-tight text-admin-ink sm:text-[34px]">Your {APP.id} business, live</h1>
        </div>

        <section className="relative isolate overflow-hidden rounded-[22px] bg-admin-stage text-admin-stage-ink shadow-[0_20px_50px_rgba(27,26,23,.25)] xl:h-[46rem] xl:rounded-[26px]" aria-label="3D command center">
          <div className="relative h-[22rem] sm:h-[28rem] xl:absolute xl:inset-0 xl:h-auto">
            <div ref={sceneRef} className="absolute inset-0 cursor-grab active:cursor-grabbing" aria-hidden data-testid="world" />
            {!webgl && (
              <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-admin-stage-ink/60">
                The 3D view needs WebGL, which this browser has turned off. All the numbers are still here.
              </div>
            )}
            <div className="absolute left-1/2 top-3.5 z-10 flex -translate-x-1/2 items-center gap-2">
              <div className="flex rounded-full border border-admin-stage-ink/10 bg-admin-glass/70 p-1 text-[13px] backdrop-blur-md" role="group" aria-label="Period">
                {PERIODS.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => setPeriod(p.key)}
                    aria-pressed={period === p.key}
                    className={`whitespace-nowrap rounded-full px-3 py-1 font-semibold transition ${period === p.key ? 'bg-admin-hot-fill text-white' : 'text-admin-stage-ink/60 hover:text-admin-stage-ink'}`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <span className="flex items-center gap-[7px] whitespace-nowrap rounded-full border border-admin-stage-ink/10 bg-admin-glass/70 px-[11px] py-1.5 text-[12px] text-admin-stage-ink/60 backdrop-blur-md">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-admin-live opacity-75 motion-safe:animate-ping" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-admin-live" />
                </span>
                Live<span className="hidden tabular-nums sm:inline"> · {new Date(now).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
              </span>
            </div>
            <p className="pointer-events-none absolute bottom-3.5 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap text-[12px] text-admin-stage-ink/50 sm:block">
              Drag to look around · click the {APP.id === 'fencing' ? 'yard' : 'showroom'}, a design, a crew or a lead source
            </p>
          </div>

          {/* Floating panels */}
          <div className="relative grid gap-3.5 p-3 sm:grid-cols-2 xl:pointer-events-none xl:absolute xl:inset-0 xl:grid-cols-[17.5rem_minmax(0,1fr)_19rem] xl:p-4">
            <div className="grid min-h-0 content-start gap-3 [scrollbar-width:none] xl:overflow-y-auto">
              <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-1">
                {kpis.map((k) => (
                  <div key={k.label} className={`${glass} px-3.5 py-3`} data-testid="kpi">
                    <p className="text-[12px] text-admin-stage-ink/60">{k.label}</p>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <b className="whitespace-nowrap text-[19px] font-bold tabular-nums">{k.value}</b>
                      {k.delta !== null && (
                        <span className={`text-[12px] font-semibold ${k.delta >= 0 ? 'text-admin-live' : 'text-admin-fall'}`}>
                          {k.delta >= 0 ? '▲ +' : '▼ '}{(k.delta * 100).toFixed(1)}%
                        </span>
                      )}
                    </div>
                    {k.spark && sparkPoints(k.spark) && (
                      <svg viewBox="0 0 100 28" preserveAspectRatio="none" className="mt-1 block h-[26px] w-full" aria-hidden>
                        <polyline points={sparkPoints(k.spark)!} fill="none" stroke={ADMIN.css.hot} strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
                      </svg>
                    )}
                    {k.note && <small className="mt-0.5 block text-[11px] text-admin-stage-ink/60">{k.note}</small>}
                  </div>
                ))}
              </div>
              <div className={`${glass} p-4`}>
                <h3 className="mb-3 flex items-baseline justify-between gap-2 text-[14px] font-bold">
                  Quotes by design <span className="text-[12px] font-medium text-admin-stage-ink/60">{num.format(t.quotes)} {sub}</span>
                </h3>
                {quoteRows.map((r) => (
                  <div key={r.label} className="mb-2.5 last:mb-0">
                    <div className="mb-1 flex justify-between gap-2 text-[12px]">
                      <span className="truncate">{r.label}</span>
                      <span className="tabular-nums text-admin-stage-ink/60">{num.format(r.count)}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-admin-stage-ink/10">
                      <i className="block h-full rounded-full bg-admin-hot transition-[width] duration-700" style={{ width: `${(r.count / quoteMax) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid min-h-0 content-start gap-3 [scrollbar-width:none] xl:col-start-3 xl:overflow-y-auto">
              <div className={`${glass} p-4`}>
                <h3 className="mb-3 flex items-baseline justify-between gap-2 text-[14px] font-bold">
                  Live activity <span className="text-[12px] font-medium text-admin-stage-ink/60">as it happens</span>
                </h3>
                <ul className="grid gap-[9px] text-[12px] tabular-nums" data-testid="live-feed">
                  {state.feed.slice(0, 7).map((e) => (
                    <li key={e.key} className={`flex items-start justify-between gap-2.5 border-b border-admin-stage-ink/[.06] pb-[9px] last:border-0 last:pb-0 ${e.key === fresh ? 'animate-[pop-in_600ms_ease-out]' : ''}`}>
                      <span className="min-w-0">
                        <b className="block truncate font-semibold">
                          <span className={`mr-1 inline-block rounded-full px-[7px] py-px text-[10.5px] font-bold ${TAGS[e.kind][1]}`}>{TAGS[e.kind][0]}</span>
                          {e.design}{e.colour ? ` · ${e.colour}` : ''}
                        </b>
                        <span className="text-admin-stage-ink/60">{e.metres ? `${e.metres} m · ` : ''}{e.where} · {ago(e.at, now)}</span>
                      </span>
                      <span className="whitespace-nowrap font-semibold">{e.kind === 'quote' || e.kind === 'survey' ? money.format(e.amount) : ''}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className={`${glass} p-4`}>
                <h3 className="mb-3 flex items-baseline justify-between gap-2 text-[14px] font-bold">
                  Site surveys <span className="text-[12px] font-medium text-admin-stage-ink/60">{num.format(booked)} {sub}</span>
                </h3>
                <div className="flex h-2.5 overflow-hidden rounded-full">
                  {surveys.map(([l, n, col]) => (
                    <i key={l} className="block h-full transition-[width] duration-700" style={{ width: `${(n / Math.max(booked, 1)) * 100}%`, background: col }} />
                  ))}
                </div>
                <ul className="mt-3 grid grid-cols-3 gap-2 text-[12px] tabular-nums">
                  {surveys.map(([l, n, col]) => (
                    <li key={l}>
                      <span className="flex items-center gap-1.5 text-admin-stage-ink/60"><i className="inline-block h-2 w-2 rounded-full" style={{ background: col }} />{l}</span>
                      <b className="mt-0.5 block text-[16px]">{num.format(n)}</b>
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
              className="fixed inset-x-0 bottom-0 z-50 max-h-[70vh] animate-[pop-in_200ms_ease-out] overflow-y-auto rounded-t-[22px] border border-admin-stage-ink/10 bg-admin-glass/95 p-5 text-admin-stage-ink shadow-[0_20px_50px_rgba(0,0,0,.4)] backdrop-blur-xl xl:absolute xl:inset-y-4 xl:left-auto xl:right-4 xl:z-20 xl:max-h-none xl:w-80 xl:rounded-[20px]"
              data-testid="live-stats"
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                {selectedPic && <img src={selectedPic} alt="" className="h-[52px] w-[52px] shrink-0 rounded-full" />}
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-admin-hot">Live stats</p>
                  <p className="mt-1 font-serif text-[22px] font-semibold leading-tight">{selected.label}</p>
                  <p className="mt-0.5 text-[13px] text-admin-stage-ink/60">{selected.sub}</p>
                </div>
                <button type="button" onClick={close} className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full bg-admin-stage-ink/10 hover:bg-admin-stage-ink/20" aria-label="Close">
                  <X size={15} />
                </button>
              </div>
              {selected.photo && <img src={selected.photo} alt={selected.label} className="mb-4 aspect-[4/3] w-full rounded-xl object-cover" />}
              <dl className="grid grid-cols-2 gap-2 tabular-nums">
                {selected.stats.map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-admin-stage-ink/5 px-3 py-2.5">
                    <dt className="text-[11.5px] text-admin-stage-ink/60">{k}</dt>
                    <dd className="mt-0.5 text-[14px] font-bold">{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3.5 text-[12.5px] leading-relaxed text-admin-stage-ink/60">{selected.note}</p>
            </div>
          )}
        </section>

        {/* Everything in the world, reachable without a mouse */}
        <div className="mt-4 flex flex-wrap items-center gap-2 text-[13px]">
          <span className="text-admin-soft">Jump to:</span>
          {all.map((n) => {
            const pic = pictureUrl(n);
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => jump(n.id)}
                className={`flex items-center rounded-full border bg-admin-card px-3 py-[5px] text-admin-ink transition hover:border-admin-hot ${selectedId === n.id ? 'border-admin-hot' : 'border-admin-line'}`}
              >
                {pic ? (
                  <img src={pic} alt="" className="mr-1.5 h-[18px] w-[18px] rounded-full" />
                ) : n.photo ? (
                  <img src={n.photo} alt="" className="mr-1.5 h-[18px] w-[18px] rounded-full object-cover" />
                ) : (
                  <span className="mr-1.5">{n.type === 'hub' ? '🏡' : '🪵'}</span>
                )}
                {n.label}
              </button>
            );
          })}
        </div>
      </main>
    </div>
  );
};
