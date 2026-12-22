import { describe, expect, it } from 'vitest';
import { checkLogin } from '../../components/admin/adminAuth';
import { WINDOW_DAYS, dashboardFor, split } from '../../components/admin/dashboardData';

describe('admin dashboard', () => {
  it('signs in only with the hard-coded username and password', () => {
    expect(checkLogin('admin', 'Visualizer@2026')).toBe(true);
    expect(checkLogin(' Admin ', 'Visualizer@2026')).toBe(true);
    expect(checkLogin('admin', 'visualizer@2026')).toBe(false);
    expect(checkLogin('someone', 'Visualizer@2026')).toBe(false);
  });

  it('covers the 30 days ending the day you sign in', () => {
    const today = new Date(2026, 11, 22, 15, 30);
    const d = dashboardFor('fencing', today);
    expect(d.days).toHaveLength(WINDOW_DAYS);
    expect(d.to).toEqual(new Date(2026, 11, 22));
    expect(d.days.at(-1)!.date).toEqual(new Date(2026, 11, 22));
    expect(d.days[0].date).toEqual(new Date(2026, 10, 23));
    // the next day the window moves on by one, keeping the days it shares
    const next = dashboardFor('fencing', new Date(2026, 11, 23));
    expect(next.days[0].date).toEqual(new Date(2026, 10, 24));
    expect(next.days[28]).toEqual(d.days[29]);
  });

  it('is the same on every visit, and the funnel only narrows', () => {
    const a = dashboardFor('kitchen', new Date(2026, 5, 10));
    expect(dashboardFor('kitchen', new Date(2026, 5, 10))).toEqual(a);
    for (const day of a.days) {
      expect(day.started).toBeLessThanOrEqual(day.visitors);
      expect(day.completed).toBeLessThanOrEqual(day.started);
      expect(day.quotes).toBeLessThanOrEqual(day.completed);
    }
    expect(a.pipeline).toBe(a.totals.quotes * a.averageJob);
  });

  it('splits a total over the labels exactly', () => {
    const rows = split(['A', 'B', 'C', 'D'], 1000, 'k');
    expect(rows.reduce((s, r) => s + r.count, 0)).toBe(1000);
    expect(split([], 10, 'k')).toEqual([]);
  });
});
