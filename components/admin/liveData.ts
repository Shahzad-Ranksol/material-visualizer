import type { AppId } from '../../apps/types';
import { dashboardFor, seeded, split } from './dashboardData';
import type { SourceId } from './pictures';

// The live command center's figures (/admin/command-center). Like the dashboard's they are made
// up: nothing is recorded on the customer path yet. Each period starts from the dashboard's seeded
// days, then a made-up event every few seconds (a design, a quote, a site survey, a snapshot) adds
// to every period it falls in, so the client can see how a live centre would move.

export type Period = 'today' | 'week' | 'month';
export const PERIODS: { key: Period; label: string; sub: string }[] = [
  { key: 'today', label: 'Today', sub: 'today' },
  { key: 'week', label: 'Week', sub: 'this week' },
  { key: 'month', label: 'Month', sub: 'last 30 days' },
];

export const CREWS = [
  { id: 'jack', label: "Jack's crew", area: 'Northern suburbs' },
  { id: 'mia', label: "Mia's crew", area: 'Beachside' },
  { id: 'liam', label: "Liam's crew", area: 'Hills district' },
  { id: 'ava', label: "Ava's crew", area: 'Southern suburbs' },
];
export const SOURCES: { id: SourceId; label: string }[] = [
  { id: 'google', label: 'Google search' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'referral', label: 'Referrals' },
  { id: 'direct', label: 'Website direct' },
];

export interface Design {
  id: string;
  title: string;
  photo?: string;
  // Price per metre (fencing), for a quote's amount
  perMetre?: number;
}

/** What the made-up events are drawn from: the app's designs, colours, average job, wording. */
export interface Catalogue {
  app: AppId;
  brand: string;
  // What a customer designs, in the plural ("fences", "kitchens")
  things: string;
  // The hub's name ("Hollin yard", "Native Coast showroom")
  hubName: string;
  designs: Design[];
  colours: string[];
  averageJob: number;
  // Metres on a quote line (fencing)
  byMetre: boolean;
}

// Designs for an app whose scenes aren't in yet (the bathroom app: "Coming soon")
export const FALLBACK_DESIGNS: Record<AppId, string[]> = {
  fencing: ['Picket', 'Privacy fence', 'Vertical slat', 'Farm fence'],
  kitchen: ['Classic with island', 'Modern U-shape', 'Galley with island'],
  bathroom: ['Walk-in shower', 'Freestanding bath', 'Double vanity', 'Wet room', 'Feature tile wall'],
  paint: ['Retro bedroom', 'Arched living room'],
};
export const FALLBACK_COLOURS: Record<AppId, string[]> = {
  fencing: ['Cedar', 'Black', 'White', 'Espresso'],
  kitchen: ['Charcoal', 'Sage', 'Midnight Navy', 'Burgundy'],
  bathroom: ['Calacatta marble', 'Matte black', 'Brushed brass', 'Terrazzo', 'Sage tile'],
  paint: ['Studio Cloud', 'Lagoon Indigo', 'Theatre Brick', 'Valley Pine'],
};

export interface Totals {
  visitors: number;
  completed: number;
  quotes: number;
  surveys: number;
  snapshots: number;
}

export interface PeriodState {
  t: Totals;
  // Per design id: designs finished, quotes; per crew id: surveys; per source id: quotes
  designs: Record<string, number>;
  designQuotes: Record<string, number>;
  crews: Record<string, number>;
  sources: Record<string, number>;
  spark: { designs: number[]; quotes: number[] };
  // The previous period's quotes over this one's, for the change
  prevFactor: number;
}

export interface FeedEvent {
  key: number;
  kind: 'design' | 'quote' | 'survey' | 'snap';
  designId: string;
  design: string;
  colour: string;
  metres?: number;
  where: string;
  sourceId: SourceId;
  crewId: string;
  amount: number;
  at: number;
}

export interface LiveState {
  periods: Record<Period, PeriodState>;
  onSite: number;
  feed: FeedEvent[];
}

const surveysOf = (quotes: number) => Math.round(quotes * 0.62);
const toMap = (rows: { label: string; count: number }[]) => Object.fromEntries(rows.map((r) => [r.label, r.count]));

/** Every period's starting point, from the dashboard's seeded days (today only partly gone). */
export function initialState(cat: Catalogue, now: Date = new Date()): LiveState {
  const base = dashboardFor(cat.app, now);
  const last = base.days[base.days.length - 1];
  const dayShare = Math.max(0.15, (now.getHours() * 60 + now.getMinutes()) / 1440);
  const rand = seeded(`${cat.app}:live:${now.toDateString()}`);
  const sumDays = (n: number): Totals =>
    base.days.slice(-n).reduce(
      (t, d) => ({ visitors: t.visitors + d.visitors, completed: t.completed + d.completed, quotes: t.quotes + d.quotes, surveys: t.surveys + surveysOf(d.quotes), snapshots: t.snapshots + d.downloads }),
      { visitors: 0, completed: 0, quotes: 0, surveys: 0, snapshots: 0 },
    );
  const totals: Record<Period, Totals> = {
    today: {
      visitors: Math.round(last.visitors * dayShare),
      completed: Math.round(last.completed * dayShare),
      quotes: Math.max(3, Math.round(last.quotes * dayShare)),
      surveys: Math.max(1, Math.round(surveysOf(last.quotes) * dayShare)),
      snapshots: Math.round(last.downloads * dayShare),
    },
    week: sumDays(7),
    month: sumDays(30),
  };
  // Today by hour so far: quiet at night, busiest in the day
  const hours = Array.from({ length: Math.max(2, now.getHours() + 1) }, (_, h) => (h < 7 ? 0.2 : h < 18 ? 1 : 0.6) * (6 + rand() * 8));
  const sparks: Record<Period, PeriodState['spark']> = {
    today: { designs: hours.map((x) => x * 0.4), quotes: hours.map((x) => x * 0.05) },
    week: { designs: base.days.slice(-7).map((d) => d.completed), quotes: base.days.slice(-7).map((d) => d.quotes) },
    month: { designs: base.days.map((d) => d.completed), quotes: base.days.map((d) => d.quotes) },
  };
  const prevFactor: Record<Period, number> = { today: 0.92 + rand() * 0.14, week: 0.9 + rand() * 0.15, month: base.previous.quotes / base.totals.quotes };
  const ids = cat.designs.map((d) => d.id);
  const period = (p: Period): PeriodState => {
    const t = totals[p];
    const key = `${cat.app}:${p}:${now.toDateString()}`;
    return {
      t,
      designs: toMap(split(ids, t.completed, `cc:d:${key}`)),
      designQuotes: toMap(split(ids, t.quotes, `cc:dq:${key}`)),
      crews: toMap(split(CREWS.map((c) => c.id), Math.max(t.surveys, 4), `cc:c:${key}`)),
      sources: toMap(split(SOURCES.map((s) => s.id), t.quotes, `cc:s:${key}`)),
      spark: sparks[p],
      prevFactor: prevFactor[p],
    };
  };
  const feedRand = seeded(`${cat.app}:feed:${now.toDateString()}:${now.getHours()}`);
  let at = now.getTime();
  const feed = Array.from({ length: 7 }, () => {
    at -= (40 + feedRand() * 90) * 1000;
    return randomEvent(cat, at, feedRand);
  });
  return { periods: { today: period('today'), week: period('week'), month: period('month') }, onSite: 12 + Math.floor(rand() * 10), feed };
}

let counter = 0;
const pick = <T,>(list: T[], rand: () => number) => list[Math.floor(rand() * list.length)];

/** A made-up event: half designs, then quotes, site surveys and snapshots. */
export function randomEvent(cat: Catalogue, at: number, rand: () => number = Math.random): FeedEvent {
  const r = rand();
  const kind: FeedEvent['kind'] = r < 0.5 ? 'design' : r < 0.76 ? 'quote' : r < 0.88 ? 'survey' : 'snap';
  // The most popular designs come up more often
  const design = cat.designs[Math.min(cat.designs.length - 1, Math.floor(rand() ** 1.6 * cat.designs.length))];
  const colour = cat.colours.length ? pick(cat.colours, rand) : '';
  const source = pick(SOURCES, rand);
  const crew = pick(CREWS, rand);
  const metres = cat.byMetre ? 14 + Math.floor(rand() * 50) : undefined;
  const amount = design.perMetre && metres ? Math.round((metres * design.perMetre) / 10) * 10 : Math.round((cat.averageJob * (0.6 + rand() * 0.9)) / 50) * 50;
  return { key: ++counter, kind, designId: design.id, design: design.title, colour, metres, where: kind === 'survey' ? crew.area : source.label, sourceId: source.id, crewId: crew.id, amount, at };
}

/** One live event added to every period it falls in. */
export function applyEvent(s: LiveState, e: FeedEvent, rand: () => number = Math.random): LiveState {
  const visitors = 1 + Math.floor(rand() * 3);
  const periods = { ...s.periods };
  for (const p of PERIODS.map((x) => x.key)) {
    const c = s.periods[p];
    const t = { ...c.t, visitors: c.t.visitors + visitors };
    const next: PeriodState = { ...c, t };
    if (e.kind === 'design') {
      t.completed += 1;
      next.designs = { ...c.designs, [e.designId]: (c.designs[e.designId] ?? 0) + 1 };
    } else if (e.kind === 'snap') {
      t.snapshots += 1;
    } else if (e.kind === 'quote') {
      t.quotes += 1;
      next.designQuotes = { ...c.designQuotes, [e.designId]: (c.designQuotes[e.designId] ?? 0) + 1 };
      next.sources = { ...c.sources, [e.sourceId]: (c.sources[e.sourceId] ?? 0) + 1 };
    } else {
      t.surveys += 1;
      next.crews = { ...c.crews, [e.crewId]: (c.crews[e.crewId] ?? 0) + 1 };
    }
    if (p === 'today' && (e.kind === 'design' || e.kind === 'quote')) {
      const key = e.kind === 'design' ? 'designs' : 'quotes';
      const arr = [...c.spark[key]];
      arr[arr.length - 1] += 1;
      next.spark = { ...c.spark, [key]: arr };
    }
    periods[p] = next;
  }
  return {
    periods,
    onSite: Math.max(4, Math.min(40, s.onSite + Math.round((rand() - 0.5) * 4))),
    feed: [e, ...s.feed].slice(0, 20),
  };
}

/** One thing in the 3D world, and what its Live Stats drawer shows. */
export interface WorldNode {
  id: string;
  type: 'hub' | 'design' | 'crew' | 'source';
  label: string;
  sub: string;
  // Size of a design, speed of a crew, height of a source's badge
  weight: number;
  rank?: number;
  photo?: string;
  // A crew's avatar (its index) or a source's logo
  pic?: number | SourceId;
  stats: [string, string][];
  note: string;
}

export interface WorldData {
  hub: WorldNode;
  designs: WorldNode[];
  crews: WorldNode[];
  sources: WorldNode[];
}

const num = new Intl.NumberFormat('en-US');
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const cmoney = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 });
const pct = (a: number, b: number, digits = 1) => (b ? `${((a / b) * 100).toFixed(digits)}%` : '—');
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The world's nodes for a period: the hub, the designs (top eight), the crews, the lead sources. */
export function worldNodes(cat: Catalogue, s: LiveState, period: Period): WorldData {
  const c = s.periods[period];
  const t = c.t;
  const sub = PERIODS.find((p) => p.key === period)!.sub;
  const top = [...cat.designs].sort((a, b) => (c.designs[b.id] ?? 0) - (c.designs[a.id] ?? 0)).slice(0, 8);
  return {
    hub: {
      id: 'hub',
      type: 'hub',
      label: cat.hubName,
      sub: `Everything ${sub}`,
      weight: 1,
      stats: [
        ['On the visualizer now', num.format(s.onSite)],
        ['Visitors', num.format(t.visitors)],
        [`${cap(cat.things)} designed`, num.format(t.completed)],
        ['Quote requests', num.format(t.quotes)],
        ['Site surveys', num.format(t.surveys)],
        ['Est. pipeline', cmoney.format(t.quotes * cat.averageJob)],
      ],
      note: `This is the business. Everything around it feeds it: the ${cat.things} people design, the crews out measuring, and where the leads come from.`,
    },
    designs: top.map((d, i) => {
      const made = c.designs[d.id] ?? 0;
      const quotes = c.designQuotes[d.id] ?? 0;
      return {
        id: `design:${d.id}`,
        type: 'design',
        label: d.title,
        sub: `${d.perMetre ? `$${Math.round(d.perMetre)}/m · ` : ''}${sub}`,
        weight: made,
        rank: i + 1,
        photo: d.photo,
        stats: [
          ['Designed', num.format(made)],
          ['Quotes', num.format(quotes)],
          ['Design → quote', pct(quotes, made)],
          ['Est. pipeline', cmoney.format(quotes * cat.averageJob)],
        ],
        note: 'Designs orbit the business. The bigger the picture, the more customers designed it.',
      };
    }),
    crews: CREWS.map((cr, i) => {
      const n = c.crews[cr.id] ?? 0;
      return {
        id: cr.id,
        type: 'crew',
        label: cr.label,
        sub: `${cr.area} · ${sub}`,
        weight: n,
        pic: i,
        stats: [
          ['Site surveys', num.format(n)],
          cat.byMetre ? ['Metres measured', `${num.format(n * (36 + (cr.label.length % 5) * 3))} m`] : ['Rooms measured', num.format(n)],
          ['Avg. job', money.format(cat.averageJob)],
          ['Next visit', `${8 + (cr.label.length % 4)}:30`],
        ],
        note: 'Each crew walks the ring road to their next site survey. The more surveys they have booked, the faster they go.',
      };
    }),
    sources: SOURCES.map((src) => {
      const n = c.sources[src.id] ?? 0;
      return {
        id: src.id,
        type: 'source',
        label: src.label,
        sub: `Lead source · ${sub}`,
        weight: n,
        pic: src.id,
        stats: [
          ['Quote requests', num.format(n)],
          ['Share of quotes', pct(n, t.quotes, 0)],
          ['Est. pipeline', cmoney.format(n * cat.averageJob)],
          ['Trend', n % 3 ? '▲ rising' : '■ steady'],
        ],
        note: 'Each badge is a place quote requests come from. The higher and bigger it floats, the more quotes it brought in.',
      };
    }),
  };
}
