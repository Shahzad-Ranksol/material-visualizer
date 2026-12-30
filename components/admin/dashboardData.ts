import type { AppId } from '../../apps/types';

// The admin dashboard's figures: the 30 days ending today, and the 30 before them for the change.
// There is no backend on the customer path, so nothing is recorded yet: these are sample figures,
// the same for a given app and day every time (seeded by the date), so the window rolls forward a
// day at a time and a reload never reshuffles it. Swap `dayFigures` for real analytics when there
// are some.

export interface DayFigures {
  date: Date;
  visitors: number;
  started: number;
  completed: number;
  quotes: number;
  downloads: number;
  shares: number;
}

export interface Totals {
  visitors: number;
  started: number;
  completed: number;
  quotes: number;
  downloads: number;
  shares: number;
}

export interface Dashboard {
  from: Date;
  to: Date;
  days: DayFigures[];
  totals: Totals;
  previous: Totals;
  // Estimated value of the quotes requested (quotes × the app's average job)
  pipeline: number;
  previousPipeline: number;
  averageJob: number;
  // Minutes a visitor spends designing, on average
  minutes: number;
  devices: { label: string; share: number }[];
}

export const WINDOW_DAYS = 30;

// The app's average installed job, in dollars, for the pipeline estimate
const AVERAGE_JOB: Record<AppId, number> = { fencing: 4200, kitchen: 16500, bathroom: 9800, paint: 1800 };
// Visitors on an ordinary weekday when the visualizer went live, and the day it did
const BASE_VISITORS: Record<AppId, number> = { fencing: 150, kitchen: 120, bathroom: 90, paint: 140 };
const LAUNCH = Date.UTC(2026, 5, 1);
const DAY = 86_400_000;

/** A small deterministic generator (mulberry32) seeded from a string. */
export function seeded(key: string): () => number {
  let h = 1779033703 ^ key.length;
  for (let i = 0; i < key.length; i++) {
    h = Math.imul(h ^ key.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

/** One day's figures for an app: the same every time for that app and day. */
export function dayFigures(app: AppId, date: Date): DayFigures {
  const rand = seeded(`${app}:${dayKey(date)}`);
  const sinceLaunch = Math.max(0, (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - LAUNCH) / DAY);
  const growth = 1 + Math.min(sinceLaunch, 540) * 0.0045;
  const weekday = date.getDay();
  const weekend = weekday === 0 || weekday === 6 ? 1.32 : weekday === 1 ? 1.08 : 1;
  const visitors = Math.round(BASE_VISITORS[app] * growth * weekend * (0.86 + rand() * 0.28));
  const started = Math.round(visitors * (0.58 + rand() * 0.1));
  const completed = Math.round(started * (0.6 + rand() * 0.1));
  const quotes = Math.round(completed * (0.1 + rand() * 0.05));
  const downloads = Math.round(completed * (0.22 + rand() * 0.08));
  const shares = Math.round(completed * (0.09 + rand() * 0.05));
  return { date, visitors, started, completed, quotes, downloads, shares };
}

const sum = (days: DayFigures[]): Totals =>
  days.reduce(
    (t, d) => ({
      visitors: t.visitors + d.visitors,
      started: t.started + d.started,
      completed: t.completed + d.completed,
      quotes: t.quotes + d.quotes,
      downloads: t.downloads + d.downloads,
      shares: t.shares + d.shares,
    }),
    { visitors: 0, started: 0, completed: 0, quotes: 0, downloads: 0, shares: 0 },
  );

const daysEnding = (app: AppId, end: Date, count: number): DayFigures[] =>
  Array.from({ length: count }, (_, i) => {
    const d = new Date(end.getFullYear(), end.getMonth(), end.getDate() - (count - 1 - i));
    return dayFigures(app, d);
  });

/** The dashboard for the 30 days ending `today` (the day you log in). */
export function dashboardFor(app: AppId, today: Date = new Date()): Dashboard {
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const days = daysEnding(app, end, WINDOW_DAYS);
  const before = daysEnding(app, new Date(end.getFullYear(), end.getMonth(), end.getDate() - WINDOW_DAYS), WINDOW_DAYS);
  const totals = sum(days);
  const previous = sum(before);
  const rand = seeded(`${app}:window:${dayKey(end)}`);
  const mobile = 0.58 + rand() * 0.06;
  const tablet = 0.09 + rand() * 0.03;
  return {
    from: days[0].date,
    to: end,
    days,
    totals,
    previous,
    averageJob: AVERAGE_JOB[app],
    pipeline: totals.quotes * AVERAGE_JOB[app],
    previousPipeline: previous.quotes * AVERAGE_JOB[app],
    minutes: Math.round((5.2 + rand() * 1.6) * 10) / 10,
    devices: [
      { label: 'Mobile', share: mobile },
      { label: 'Desktop', share: 1 - mobile - tablet },
      { label: 'Tablet', share: tablet },
    ],
  };
}

/**
 * Splits `total` over `labels` with weights falling off in order (the first the most popular),
 * deterministic for the key: the designs and colours customers chose.
 */
export function split(labels: string[], total: number, key: string): { label: string; count: number }[] {
  if (!labels.length) return [];
  const rand = seeded(key);
  const weights = labels.map((_, i) => (1 / (1 + i * 0.45)) * (0.8 + rand() * 0.4));
  const all = weights.reduce((a, b) => a + b, 0);
  const counts = weights.map((w) => Math.floor((w / all) * total));
  counts[0] += total - counts.reduce((a, b) => a + b, 0);
  return labels.map((label, i) => ({ label, count: counts[i] })).sort((a, b) => b.count - a.count);
}

/** The change from `before` to `now`, as a fraction (0.12 = up 12%). */
export const change = (now: number, before: number) => (before ? (now - before) / before : 0);
