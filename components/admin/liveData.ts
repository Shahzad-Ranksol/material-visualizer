import type { AppId } from '../../apps/types';
import { dayFigures, seeded, split } from './dashboardData';

// The live command center's figures. Like the dashboard's they are SAMPLE data: nothing is recorded
// on the customer path yet. A period's totals start from the dashboard's seeded days, then a stream
// of made-up events (a design finished, a quote asked for…) arrives every few seconds and adds to
// them, so the client can see how a live centre would move. The page says so on screen.

export type Period = 'day' | 'week' | 'month';
export const PERIODS: { key: Period; label: string; days: number }[] = [
  { key: 'day', label: 'Today', days: 1 },
  { key: 'week', label: '7 days', days: 7 },
  { key: 'month', label: '30 days', days: 30 },
];

export type NodeType = 'hub' | 'design' | 'region' | 'source';

/** One thing in the 3D world, and what its Live Stats drawer shows. */
export interface WorldNode {
  id: string;
  type: NodeType;
  label: string;
  sub: string;
  // Size of a design, speed of a region's van, height of a source's column
  weight: number;
  rank?: number;
  photo?: string;
  stats: [string, string][];
}

export interface FeedEvent {
  key: number;
  kind: 'design' | 'quote' | 'download' | 'share';
  title: string;
  detail: string;
  region: string;
  amount?: number;
  at: number;
}

export interface Catalogue {
  app: AppId;
  brand: string;
  designs: { id: string; title: string; photo?: string; perMetre?: number }[];
  colours: string[];
  averageJob: number;
}

export interface LiveState {
  period: Period;
  visitors: number;
  started: number;
  completed: number;
  quotes: number;
  pipeline: number;
  downloads: number;
  shares: number;
  onlineNow: number;
  // Per design id / colour / region / source: designs finished (regions: quotes; sources: visitors)
  byDesign: Record<string, number>;
  byColour: Record<string, number>;
  byRegion: Record<string, number>;
  bySource: Record<string, number>;
  // Each design's quotes, for its drawer
  quotesByDesign: Record<string, number>;
  spark: { visitors: number[]; completed: number[]; quotes: number[]; pipeline: number[] };
  previous: { visitors: number; completed: number; quotes: number; pipeline: number };
  feed: FeedEvent[];
  seq: number;
}

export const REGIONS = ['North', 'South', 'East', 'West', 'Central'];
export const SOURCES = ['Google search', 'Instagram', 'Facebook', 'Direct', 'Showroom QR'];

const toMap = (rows: { label: string; count: number }[]) => Object.fromEntries(rows.map((r) => [r.label, r.count]));

const days = (app: AppId, end: Date, count: number, offset = 0) =>
  Array.from({ length: count }, (_, i) => dayFigures(app, new Date(end.getFullYear(), end.getMonth(), end.getDate() - offset - (count - 1 - i))));

/** The period's starting point: the seeded days (today only partly gone), before any live events. */
export function initialState(cat: Catalogue, period: Period, now: Date = new Date()): LiveState {
  const n = PERIODS.find((p) => p.key === period)!.days;
  const span = days(cat.app, now, n);
  const before = days(cat.app, now, n, n);
  // Today is only as far through as the clock
  const dayShare = Math.max(0.08, (now.getHours() * 60 + now.getMinutes()) / 1440);
  const part = (d: (typeof span)[number], i: number, key: 'visitors' | 'started' | 'completed' | 'quotes' | 'downloads' | 'shares') =>
    i === span.length - 1 ? Math.round(d[key] * dayShare) : d[key];
  const total = (key: 'visitors' | 'started' | 'completed' | 'quotes' | 'downloads' | 'shares') => span.reduce((s, d, i) => s + part(d, i, key), 0);
  const prevTotal = (key: 'visitors' | 'completed' | 'quotes') => before.reduce((s, d, i) => s + (i === before.length - 1 ? Math.round(d[key] * dayShare) : d[key]), 0);

  const visitors = total('visitors');
  const completed = total('completed');
  const quotes = total('quotes');
  const key = `${cat.app}:${period}:${now.toDateString()}`;
  const byDesign = toMap(split(cat.designs.map((d) => d.id), completed, `${key}:designs`));
  const rand = seeded(`${key}:quotes`);
  const quotesByDesign = Object.fromEntries(cat.designs.map((d) => [d.id, Math.round((byDesign[d.id] ?? 0) * (0.09 + rand() * 0.06))]));
  // Sparklines: by hour for today, by day otherwise
  const spark = period === 'day' ? hourly(cat.app, now, cat.averageJob) : {
    visitors: span.map((d, i) => part(d, i, 'visitors')),
    completed: span.map((d, i) => part(d, i, 'completed')),
    quotes: span.map((d, i) => part(d, i, 'quotes')),
    pipeline: span.map((d, i) => part(d, i, 'quotes') * cat.averageJob),
  };
  return {
    period,
    visitors,
    started: total('started'),
    completed,
    quotes,
    pipeline: quotes * cat.averageJob,
    downloads: total('downloads'),
    shares: total('shares'),
    onlineNow: 6 + Math.floor(seeded(`${key}:online`)() * 14),
    byDesign,
    byColour: toMap(split(cat.colours, completed, `${key}:colours`)),
    byRegion: toMap(split(REGIONS, quotes, `${key}:regions`)),
    bySource: toMap(split(SOURCES, visitors, `${key}:sources`)),
    quotesByDesign,
    spark,
    previous: { visitors: prevTotal('visitors'), completed: prevTotal('completed'), quotes: prevTotal('quotes'), pipeline: prevTotal('quotes') * cat.averageJob },
    feed: seedFeed(cat, now),
    seq: 100,
  };
}

// Today by hour so far: an evening-heavy curve over the day's seeded totals
function hourly(app: AppId, now: Date, averageJob: number) {
  const today = dayFigures(app, now);
  const curve = Array.from({ length: 24 }, (_, h) => 0.3 + Math.exp(-((h - 20) ** 2) / 18) + 0.6 * Math.exp(-((h - 12) ** 2) / 10));
  const all = curve.reduce((a, b) => a + b, 0);
  const upTo = curve.slice(0, Math.max(2, now.getHours() + 1));
  const of = (n: number) => upTo.map((c) => Math.round((n * c) / all));
  const quotes = of(today.quotes);
  return { visitors: of(today.visitors), completed: of(today.completed), quotes, pipeline: quotes.map((q) => q * averageJob) };
}

let counter = 0;

/** A made-up event: mostly designs finished, some quotes, downloads and shares. */
export function randomEvent(cat: Catalogue, at: number, rand: () => number = Math.random): FeedEvent {
  const r = rand();
  const kind: FeedEvent['kind'] = r < 0.5 ? 'design' : r < 0.72 ? 'quote' : r < 0.88 ? 'download' : 'share';
  const design = pickWeighted(cat.designs, rand);
  const colour = cat.colours.length ? cat.colours[Math.floor(rand() ** 1.6 * cat.colours.length)] : '';
  const region = REGIONS[Math.floor(rand() * REGIONS.length)];
  let detail = colour;
  let amount: number | undefined;
  if (kind === 'quote') {
    if (design.perMetre) {
      const metres = 20 + Math.round(rand() * 22) * 5;
      amount = Math.round(design.perMetre * metres);
      detail = [colour, `${metres} m`].filter(Boolean).join(' · ');
    } else {
      amount = Math.round((cat.averageJob * (0.6 + rand() * 0.9)) / 50) * 50;
    }
  }
  return { key: ++counter, kind, title: design.title, detail, region, amount, at };
}

function pickWeighted<T>(list: T[], rand: () => number): T {
  // Earlier entries (the most popular designs) come up more often
  const i = Math.floor(rand() ** 1.8 * list.length);
  return list[Math.min(i, list.length - 1)];
}

function seedFeed(cat: Catalogue, now: Date): FeedEvent[] {
  const rand = seeded(`${cat.app}:feed:${now.toDateString()}:${now.getHours()}`);
  let t = now.getTime();
  return Array.from({ length: 8 }, () => {
    t -= 40_000 + rand() * 140_000;
    return randomEvent(cat, t, rand);
  });
}

/** One live event added to the state. */
export function applyEvent(cat: Catalogue, s: LiveState, e: FeedEvent): LiveState {
  const design = cat.designs.find((d) => d.title === e.title);
  const next: LiveState = {
    ...s,
    feed: [e, ...s.feed].slice(0, 12),
    seq: s.seq + 1,
    visitors: s.visitors + 1 + Math.floor(Math.random() * 3),
    onlineNow: Math.max(3, Math.min(40, s.onlineNow + Math.round((Math.random() - 0.45) * 3))),
    spark: { ...s.spark },
  };
  next.bySource = { ...s.bySource };
  const source = SOURCES[Math.floor(Math.random() ** 1.5 * SOURCES.length)];
  next.bySource[source] = (next.bySource[source] ?? 0) + (next.visitors - s.visitors);
  const bump = (key: keyof LiveState['spark'], by: number) => {
    const arr = [...next.spark[key]];
    arr[arr.length - 1] += by;
    next.spark[key] = arr;
  };
  bump('visitors', next.visitors - s.visitors);
  if (e.kind === 'design') {
    next.started = s.started + 1;
    next.completed = s.completed + 1;
    if (design) next.byDesign = { ...s.byDesign, [design.id]: (s.byDesign[design.id] ?? 0) + 1 };
    if (e.detail && s.byColour[e.detail.split(' · ')[0]] !== undefined) {
      const c = e.detail.split(' · ')[0];
      next.byColour = { ...s.byColour, [c]: s.byColour[c] + 1 };
    }
    bump('completed', 1);
  } else if (e.kind === 'quote') {
    next.quotes = s.quotes + 1;
    next.pipeline = s.pipeline + (e.amount ?? cat.averageJob);
    next.byRegion = { ...s.byRegion, [e.region]: (s.byRegion[e.region] ?? 0) + 1 };
    if (design) next.quotesByDesign = { ...s.quotesByDesign, [design.id]: (s.quotesByDesign[design.id] ?? 0) + 1 };
    bump('quotes', 1);
    bump('pipeline', e.amount ?? cat.averageJob);
  } else if (e.kind === 'download') {
    next.downloads = s.downloads + 1;
  } else {
    next.shares = s.shares + 1;
  }
  return next;
}

const num = new Intl.NumberFormat('en-US');
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

/** The world's nodes from the state: the showroom, the top designs, the regions' vans, the sources. */
export function worldNodes(cat: Catalogue, s: LiveState, periodLabel: string): { hub: WorldNode; designs: WorldNode[]; regions: WorldNode[]; sources: WorldNode[] } {
  const top = [...cat.designs].sort((a, b) => (s.byDesign[b.id] ?? 0) - (s.byDesign[a.id] ?? 0)).slice(0, 8);
  return {
    hub: {
      id: 'hub',
      type: 'hub',
      label: cat.brand,
      sub: `The visualizer · ${periodLabel}`,
      weight: 1,
      stats: [
        ['Online now', num.format(s.onlineNow)],
        ['Visitors', num.format(s.visitors)],
        ['Designs finished', num.format(s.completed)],
        ['Quote requests', num.format(s.quotes)],
        ['Pipeline', money.format(s.pipeline)],
        ['Visitor → quote', `${((s.quotes / Math.max(1, s.visitors)) * 100).toFixed(1)}%`],
      ],
    },
    designs: top.map((d, i) => {
      const made = s.byDesign[d.id] ?? 0;
      const quotes = s.quotesByDesign[d.id] ?? 0;
      return {
        id: `design:${d.id}`,
        type: 'design',
        label: d.title,
        sub: `#${i + 1} most designed · ${periodLabel}`,
        weight: made,
        rank: i + 1,
        photo: d.photo,
        stats: [
          ['Designs finished', num.format(made)],
          ['Quote requests', num.format(quotes)],
          ['Design → quote', `${((quotes / Math.max(1, made)) * 100).toFixed(1)}%`],
          ['Est. pipeline', money.format(quotes * cat.averageJob)],
        ],
      };
    }),
    regions: REGIONS.map((r) => {
      const q = s.byRegion[r] ?? 0;
      return {
        id: `region:${r}`,
        type: 'region',
        label: r,
        sub: `Install region · ${periodLabel}`,
        weight: q,
        stats: [
          ['Quote requests', num.format(q)],
          ['Est. pipeline', money.format(q * cat.averageJob)],
          ['Share of quotes', `${((q / Math.max(1, s.quotes)) * 100).toFixed(0)}%`],
          ['Avg. job', money.format(cat.averageJob)],
        ],
      };
    }),
    sources: SOURCES.map((src) => {
      const v = s.bySource[src] ?? 0;
      return {
        id: `source:${src}`,
        type: 'source',
        label: src,
        sub: `Where visitors came from · ${periodLabel}`,
        weight: v,
        stats: [
          ['Visitors', num.format(v)],
          ['Share of visitors', `${((v / Math.max(1, s.visitors)) * 100).toFixed(0)}%`],
          ['Designs (est.)', num.format(Math.round((v * s.completed) / Math.max(1, s.visitors)))],
          ['Quotes (est.)', num.format(Math.round((v * s.quotes) / Math.max(1, s.visitors)))],
        ],
      };
    }),
  };
}
