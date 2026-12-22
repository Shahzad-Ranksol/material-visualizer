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

import { applyEvent, initialState, randomEvent, worldNodes, type Catalogue } from '../../components/admin/liveData';

describe('live command center', () => {
  const cat: Catalogue = {
    app: 'fencing',
    brand: 'Hollin',
    designs: [{ id: 'a', title: 'Design A', perMetre: 100 }, { id: 'b', title: 'Design B' }],
    colours: ['Cedar', 'Black'],
    averageJob: 4200,
  };

  it('starts each period from the seeded days, today only partly gone', () => {
    const noon = new Date(2026, 11, 22, 12, 0);
    const day = initialState(cat, 'day', noon);
    const month = initialState(cat, 'month', noon);
    expect(day.visitors).toBeGreaterThan(0);
    expect(month.visitors).toBeGreaterThan(day.visitors * 20);
    expect(month.spark.visitors).toHaveLength(30);
    expect(initialState(cat, 'week', noon)).toMatchObject({ visitors: initialState(cat, 'week', noon).visitors });
  });

  it('adds each live event to the totals', () => {
    const s = initialState(cat, 'day', new Date(2026, 11, 22, 12, 0));
    let quote = randomEvent(cat, Date.now(), () => 0.6);
    expect(quote.kind).toBe('quote');
    const after = applyEvent(cat, s, quote);
    expect(after.quotes).toBe(s.quotes + 1);
    expect(after.pipeline).toBe(s.pipeline + quote.amount!);
    expect(after.feed[0]).toBe(quote);
    quote = randomEvent(cat, Date.now(), () => 0.1);
    expect(applyEvent(cat, after, quote).completed).toBe(after.completed + 1);
  });

  it('puts the showroom, the designs, five regions and five sources in the world', () => {
    const w = worldNodes(cat, initialState(cat, 'day'), 'today');
    expect(w.hub.type).toBe('hub');
    expect(w.designs.map((d) => d.rank)).toEqual([1, 2]);
    expect(w.regions).toHaveLength(5);
    expect(w.sources).toHaveLength(5);
  });
});
