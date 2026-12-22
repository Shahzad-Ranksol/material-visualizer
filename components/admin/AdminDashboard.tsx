import React, { useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight, Download, Eye, FileText, LogOut, MousePointerClick, Palette, Share2, Smartphone, Timer, TrendingUp } from 'lucide-react';
import { APP } from '../../apps';
import { APP_SCENES } from '../../scenes/appScenes';
import { STUDIO_MATERIALS } from '../../scenes/materials';
import { isSignedIn, signOut } from './adminAuth';
import { change, dashboardFor, split, type DayFigures } from './dashboardData';

const num = new Intl.NumberFormat('en-US');
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const compactMoney = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 });
const pct = (x: number, digits = 1) => `${(x * 100).toFixed(digits)}%`;
const shortDate = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const longDate = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const SPRUCE = '#1e2b29';
const BRASS = '#a9824a';
const SAGE = '#7d9a8c';

/** The admin dashboard (/admin/dashboard): the visualizer's last 30 days, worked out on each visit. */
export const AdminDashboard: React.FC = () => {
  const navigate = useNavigate();
  // The window is the 30 days ending the day you open it
  const data = useMemo(() => dashboardFor(APP.id, new Date()), []);
  const designs = useMemo(
    () => split(APP_SCENES.map((s) => s.title), data.totals.completed, `${APP.id}:designs:${data.to.toDateString()}`)
      .map((d) => ({ ...d, thumb: APP_SCENES.find((s) => s.title === d.label)?.thumbnail })),
    [data],
  );
  const finishes = useMemo(() => {
    const collections = new Set(APP_SCENES.map((s) => s.collection ?? s.id));
    const seen = new Map<string, string>();
    for (const m of STUDIO_MATERIALS) {
      if (collections.has(m.collection as never) && m.id !== 'kit-pure-white' && !seen.has(m.name)) seen.set(m.name, m.thumbnail);
    }
    const names = [...seen.keys()].slice(0, 8);
    return split(names, data.totals.completed, `${APP.id}:finishes:${data.to.toDateString()}`).map((f) => ({ ...f, thumb: seen.get(f.label) }));
  }, [data]);

  if (!isSignedIn()) return <Navigate to="/admin" replace />;

  const { totals, previous } = data;
  const quoteRate = totals.quotes / totals.visitors;
  const designerQuoteRate = totals.quotes / totals.completed;

  return (
    <div className="min-h-screen bg-paper" data-testid="admin-dashboard">
      <header className="sticky top-0 z-30 border-b border-line bg-paper/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-4 px-4 py-4 sm:px-8">
          <div className="flex items-center gap-4">
            <div className="flex flex-col leading-none">
              <span className="font-serif text-[22px] font-semibold text-spruce">{APP.brand}</span>
              <span className="mt-1 text-[10px] font-medium uppercase tracking-[0.2em] text-spruce-soft">{APP.product}</span>
            </div>
            <span className="hidden h-8 w-px bg-line sm:block" />
            <span className="hidden text-[13px] font-medium text-spruce-soft sm:block">Visualizer dashboard</span>
          </div>
          <button
            onClick={() => { signOut(); navigate('/admin', { replace: true }); }}
            className="flex items-center gap-2 rounded-full border border-line px-4 py-2 text-[13px] font-medium text-spruce transition hover:border-spruce"
            data-testid="admin-signout"
          >
            <LogOut size={15} /> Sign out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] px-4 pb-16 pt-8 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[12px] font-medium uppercase tracking-[0.18em] text-brass">Overview</p>
            <h1 className="mt-2 font-serif text-[32px] leading-tight text-spruce sm:text-[38px]">Your visualizer at work</h1>
          </div>
          <div className="flex items-center gap-2">
            <span className="whitespace-nowrap rounded-full border border-line bg-white px-4 py-2 text-[12.5px] text-spruce sm:text-[13px]" data-testid="admin-range">
              <span className="hidden sm:inline">Last 30 days · </span>{longDate(data.from)} – {longDate(data.to)}
            </span>
            <span className="whitespace-nowrap rounded-full bg-mist px-3 py-2 text-[11px] font-medium uppercase tracking-[0.12em] text-spruce-soft" title="No analytics are recorded yet: these are sample figures">
              Sample data
            </span>
          </div>
        </div>

        {/* The headline: what it brought in */}
        <section className="relative mt-7 overflow-hidden rounded-2xl bg-spruce p-6 text-paper sm:p-8">
          <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full border border-paper/10" />
          <div aria-hidden className="pointer-events-none absolute -bottom-24 right-40 h-56 w-56 rounded-full border border-brass/25" />
          <div className="relative grid gap-6 lg:grid-cols-[1.5fr_1fr] lg:items-center">
            <div>
              <p className="flex items-center gap-2 text-[12px] font-medium uppercase tracking-[0.18em] text-brass-light">
                <TrendingUp size={15} /> Growth this month
              </p>
              <p className="mt-3 font-serif text-[26px] leading-snug sm:text-[32px]">
                {num.format(totals.quotes)} quote requests, an estimated{' '}
                <span className="text-brass-light">{money.format(data.pipeline)}</span> in new business.
              </p>
              <p className="mt-3 max-w-xl text-[14px] leading-relaxed text-paper/70">
                {num.format(totals.completed)} customers designed their own {APP.product.toLowerCase()} and saw it before they asked for a price.
                That is {pct(change(data.pipeline, data.previousPipeline), 0)} more pipeline than the 30 days before.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <HeroStat label="Visitor → quote" value={pct(quoteRate)} />
              <HeroStat label="Designer → quote" value={pct(designerQuoteRate)} />
              <HeroStat label="Avg. job value" value={money.format(data.averageJob)} />
              <HeroStat label="Time designing" value={`${data.minutes} min`} />
            </div>
          </div>
        </section>

        {/* The four numbers */}
        <section className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi icon={<Eye size={17} />} label="Visitors" value={num.format(totals.visitors)} delta={change(totals.visitors, previous.visitors)} series={data.days.map((d) => d.visitors)} />
          <Kpi icon={<Palette size={17} />} label="Designs created" value={num.format(totals.completed)} delta={change(totals.completed, previous.completed)} series={data.days.map((d) => d.completed)} />
          <Kpi icon={<FileText size={17} />} label="Quote requests" value={num.format(totals.quotes)} delta={change(totals.quotes, previous.quotes)} series={data.days.map((d) => d.quotes)} />
          <Kpi icon={<TrendingUp size={17} />} label="Est. pipeline value" value={compactMoney.format(data.pipeline)} delta={change(data.pipeline, data.previousPipeline)} series={data.days.map((d) => d.quotes * data.averageJob)} />
        </section>

        {/* Daily trend + funnel */}
        <section className="mt-6 grid gap-4 xl:grid-cols-[1.7fr_1fr]">
          <Card title="Daily activity" note="Visitors, designs created and quote requests each day">
            <TrendChart days={data.days} />
          </Card>
          <Card title="From visit to quote" note="Where customers go in the visualizer">
            <Funnel
              steps={[
                { label: 'Visited', value: totals.visitors },
                { label: 'Started a design', value: totals.started },
                { label: 'Finished a design', value: totals.completed },
                { label: 'Requested a quote', value: totals.quotes },
              ]}
            />
          </Card>
        </section>

        {/* What customers choose */}
        <section className="mt-6 grid gap-4 lg:grid-cols-2">
          {designs.length > 0 && (
            <Card title="Most designed" note="The designs customers finished">
              <Ranking rows={designs.slice(0, 6)} total={totals.completed} color={SPRUCE} />
            </Card>
          )}
          {finishes.length > 0 && (
            <Card title="Most chosen colours" note="Finishes on finished designs">
              <Ranking rows={finishes} total={totals.completed} color={BRASS} round />
            </Card>
          )}
        </section>

        {/* Engagement */}
        <section className="mt-6 grid gap-4 lg:grid-cols-3">
          <Card title="Engagement">
            <div className="grid grid-cols-2 gap-3">
              <MiniStat icon={<MousePointerClick size={16} />} label="Designs started" value={num.format(totals.started)} />
              <MiniStat icon={<Timer size={16} />} label="Avg. time designing" value={`${data.minutes} min`} />
              <MiniStat icon={<Download size={16} />} label="Images downloaded" value={num.format(totals.downloads)} />
              <MiniStat icon={<Share2 size={16} />} label="Designs shared" value={num.format(totals.shares)} />
            </div>
          </Card>
          <Card title="Devices" note="Where customers design">
            <Devices devices={data.devices} />
          </Card>
          <Card title="Why it matters">
            <ul className="space-y-3 text-[14px] leading-relaxed text-spruce">
              <Point>
                Customers who finish a design ask for a quote <b>{(designerQuoteRate / quoteRate).toFixed(1)}×</b> as often as visitors overall.
              </Point>
              <Point>
                <b>{pct(totals.completed / totals.visitors, 0)}</b> of visitors finish a design: they choose the style, colour and length themselves.
              </Point>
              <Point>
                Every quote arrives with the customer’s design attached, so there’s less back and forth before you price it.
              </Point>
            </ul>
          </Card>
        </section>
      </main>
    </div>
  );
};

const HeroStat: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="rounded-xl border border-paper/15 bg-paper/5 px-4 py-3">
    <p className="text-[11px] uppercase tracking-[0.14em] text-paper/60">{label}</p>
    <p className="mt-1 text-[22px] font-semibold tabular-nums">{value}</p>
  </div>
);

const Card: React.FC<{ title: string; note?: string; children: React.ReactNode }> = ({ title, note, children }) => (
  <div className="rounded-2xl border border-line bg-white p-5 sm:p-6">
    <h2 className="text-[16px] font-semibold text-spruce">{title}</h2>
    {note && <p className="mt-0.5 text-[13px] text-spruce-soft">{note}</p>}
    <div className="mt-5">{children}</div>
  </div>
);

const Delta: React.FC<{ value: number }> = ({ value }) => {
  const up = value >= 0;
  return (
    <span className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[12px] font-medium tabular-nums ${up ? 'bg-[#e7f0ea] text-[#2f6b4a]' : 'bg-[#f7e9e4] text-[#8a3b25]'}`}>
      {up ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
      {pct(Math.abs(value))}
    </span>
  );
};

const Kpi: React.FC<{ icon: React.ReactNode; label: string; value: string; delta: number; series: number[] }> = ({ icon, label, value, delta, series }) => (
  <div className="rounded-2xl border border-line bg-white p-5">
    <div className="flex items-center justify-between">
      <span className="flex items-center gap-2 text-[13px] font-medium text-spruce-soft">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-mist text-brass">{icon}</span>
        {label}
      </span>
      <Delta value={delta} />
    </div>
    <p className="mt-4 text-[30px] font-semibold leading-none tabular-nums text-spruce">{value}</p>
    <p className="mt-1.5 text-[12px] text-spruce-soft">vs. previous 30 days</p>
    <Sparkline values={series} />
  </div>
);

const Sparkline: React.FC<{ values: number[] }> = ({ values }) => {
  const max = Math.max(...values);
  const min = Math.min(...values);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${28 - ((v - min) / (max - min || 1)) * 26}`).join(' ');
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="mt-4 h-9 w-full" aria-hidden>
      <polygon points={`0,30 ${pts} 100,30`} fill={BRASS} opacity={0.1} />
      <polyline points={pts} fill="none" stroke={BRASS} strokeWidth={1.6} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
};

const SERIES = [
  { key: 'visitors', label: 'Visitors', color: SAGE },
  { key: 'completed', label: 'Designs created', color: SPRUCE },
  { key: 'quotes', label: 'Quote requests', color: BRASS },
] as const;

const TrendChart: React.FC<{ days: DayFigures[] }> = ({ days }) => {
  const [hover, setHover] = useState<number | null>(null);
  const W = 100;
  const H = 100;
  const step = Math.ceil(Math.max(...days.map((d) => d.visitors)) / 4 / 25) * 25;
  const max = step * 4;
  const x = (i: number) => (i / (days.length - 1)) * W;
  const y = (v: number) => H - (v / max) * H;
  const line = (key: (typeof SERIES)[number]['key']) => days.map((d, i) => `${x(i)},${y(d[key])}`).join(' ');
  const ticks = [0, 1, 2, 3, 4].map((t) => step * t);
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setHover(Math.max(0, Math.min(days.length - 1, Math.round(((e.clientX - r.left) / r.width) * (days.length - 1)))));
  };
  const h = hover !== null ? days[hover] : null;

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-4">
        {SERIES.map((s) => (
          <span key={s.key} className="flex items-center gap-2 text-[12.5px] text-spruce-soft">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} /> {s.label}
          </span>
        ))}
      </div>
      <div className="flex gap-3">
        <div className="flex h-[260px] flex-col justify-between pb-0 text-right text-[11px] tabular-nums text-spruce-soft">
          {[...ticks].reverse().map((t) => (
            <span key={t} className="-translate-y-1/2 first:translate-y-0 last:translate-y-0">{num.format(t)}</span>
          ))}
        </div>
        <div className="relative h-[260px] flex-1" onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-label="Daily activity chart">
            {ticks.map((t) => (
              <line key={t} x1={0} x2={W} y1={y(t)} y2={y(t)} stroke="#ece7dc" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            ))}
            <polygon points={`0,${H} ${line('visitors')} ${W},${H}`} fill={SAGE} opacity={0.14} />
            {SERIES.map((s) => (
              <polyline key={s.key} points={line(s.key)} fill="none" stroke={s.color} strokeWidth={s.key === 'visitors' ? 1.5 : 2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
            ))}
            {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={0} y2={H} stroke={SPRUCE} strokeOpacity={0.25} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
          </svg>
          {h && hover !== null && (
            <>
              {SERIES.map((s) => (
                <span key={s.key} className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white" style={{ left: `${x(hover)}%`, top: `${y(h[s.key])}%`, background: s.color }} />
              ))}
              <div
                className="pointer-events-none absolute top-2 z-10 min-w-[170px] rounded-xl border border-line bg-white px-3.5 py-3 shadow-lg"
                style={hover > days.length / 2 ? { right: `${100 - x(hover) + 2}%` } : { left: `${x(hover) + 2}%` }}
              >
                <p className="text-[12px] font-semibold text-spruce">{h.date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</p>
                {SERIES.map((s) => (
                  <p key={s.key} className="mt-1.5 flex items-center justify-between gap-4 text-[12.5px] text-spruce-soft">
                    <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: s.color }} />{s.label}</span>
                    <span className="font-medium tabular-nums text-spruce">{num.format(h[s.key])}</span>
                  </p>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
      <div className="ml-10 mt-2 flex justify-between text-[11px] text-spruce-soft">
        {[0, 7, 14, 21, days.length - 1].map((i) => (
          <span key={i}>{shortDate(days[i].date)}</span>
        ))}
      </div>
    </div>
  );
};

const Funnel: React.FC<{ steps: { label: string; value: number }[] }> = ({ steps }) => (
  <ol className="space-y-4">
    {steps.map((s, i) => {
      const share = s.value / steps[0].value;
      const fromLast = i ? s.value / steps[i - 1].value : 1;
      return (
        <li key={s.label}>
          <div className="flex items-baseline justify-between text-[13px]">
            <span className="font-medium text-spruce">{s.label}</span>
            <span className="tabular-nums text-spruce-soft">
              <b className="font-semibold text-spruce">{num.format(s.value)}</b>
              {i > 0 && <span className="ml-2">{pct(fromLast, 0)} of previous</span>}
            </span>
          </div>
          <div className="mt-1.5 h-9 overflow-hidden rounded-lg bg-mist">
            <div className="flex h-full items-center rounded-lg px-3 text-[12px] font-medium text-paper transition-all" style={{ width: `${Math.max(share * 100, 9)}%`, background: i === steps.length - 1 ? BRASS : SPRUCE, opacity: 1 - i * 0.12 }}>
              {pct(share, 0)}
            </div>
          </div>
        </li>
      );
    })}
  </ol>
);

const Ranking: React.FC<{ rows: { label: string; count: number; thumb?: string }[]; total: number; color: string; round?: boolean }> = ({ rows, total, color, round }) => {
  const max = rows[0]?.count || 1;
  return (
    <ul className="space-y-3.5">
      {rows.map((r) => (
        <li key={r.label} className="flex items-center gap-3">
          {r.thumb ? (
            <img src={r.thumb} alt="" className={`h-10 w-10 shrink-0 border border-line object-cover ${round ? 'rounded-full' : 'rounded-lg'}`} />
          ) : (
            <span className="h-10 w-10 shrink-0 rounded-lg bg-mist" />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
              <span className="truncate font-medium text-spruce">{r.label}</span>
              <span className="shrink-0 tabular-nums text-spruce-soft">
                {num.format(r.count)} <span className="ml-1 text-[12px]">{pct(r.count / total, 0)}</span>
              </span>
            </div>
            <div className="mt-1.5 h-1.5 rounded-full bg-mist">
              <div className="h-full rounded-full" style={{ width: `${(r.count / max) * 100}%`, background: color }} />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
};

const MiniStat: React.FC<{ icon: React.ReactNode; label: string; value: string }> = ({ icon, label, value }) => (
  <div className="rounded-xl bg-mist/60 p-4">
    <span className="text-brass">{icon}</span>
    <p className="mt-2 text-[20px] font-semibold tabular-nums text-spruce">{value}</p>
    <p className="text-[12px] text-spruce-soft">{label}</p>
  </div>
);

const DEVICE_COLORS = [SPRUCE, BRASS, SAGE];

const Devices: React.FC<{ devices: { label: string; share: number }[] }> = ({ devices }) => (
  <div>
    <div className="flex h-3 overflow-hidden rounded-full">
      {devices.map((d, i) => (
        <span key={d.label} style={{ width: `${d.share * 100}%`, background: DEVICE_COLORS[i] }} />
      ))}
    </div>
    <ul className="mt-5 space-y-3">
      {devices.map((d, i) => (
        <li key={d.label} className="flex items-center justify-between text-[13.5px]">
          <span className="flex items-center gap-2 text-spruce">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: DEVICE_COLORS[i] }} />
            {d.label}
          </span>
          <span className="font-medium tabular-nums text-spruce">{pct(d.share, 0)}</span>
        </li>
      ))}
    </ul>
    <p className="mt-5 flex items-start gap-2 rounded-xl bg-mist/60 p-3 text-[12.5px] leading-relaxed text-spruce-soft">
      <Smartphone size={15} className="mt-0.5 shrink-0 text-brass" />
      Most customers design on their phone, often standing in the garden or the room itself.
    </p>
  </div>
);

const Point: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <li className="flex gap-2.5">
    <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-brass" />
    <span>{children}</span>
  </li>
);
