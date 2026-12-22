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

import { CREWS, SOURCES, applyEvent, initialState, randomEvent, worldNodes, type Catalogue } from '../../components/admin/liveData';

describe('live command center', () => {
  const cat: Catalogue = {
    app: 'bathroom',
    brand: 'Hollin',
    things: 'bathrooms',
    hubName: 'Hollin showroom',
    designs: [{ id: 'a', title: 'Design A', perMetre: 100 }, { id: 'b', title: 'Design B' }],
    colours: ['Cedar', 'Black'],
    averageJob: 4200,
    byMetre: false,
  };
  const noon = new Date(2026, 11, 22, 12, 0);

  it('starts every period from the seeded days, today only partly gone', () => {
    const s = initialState(cat, noon);
    expect(s.periods.today.t.visitors).toBeGreaterThan(0);
    expect(s.periods.month.t.visitors).toBeGreaterThan(s.periods.week.t.visitors);
    expect(s.periods.week.t.visitors).toBeGreaterThan(s.periods.today.t.visitors);
    expect(s.periods.month.spark.designs).toHaveLength(30);
    expect(initialState(cat, noon).periods).toEqual(s.periods);
    expect(s.feed).toHaveLength(7);
  });

  it('adds each live event to every period', () => {
    const s = initialState(cat, noon);
    const quote = randomEvent(cat, Date.now(), () => 0.6);
    expect(quote.kind).toBe('quote');
    const after = applyEvent(s, quote);
    for (const p of ['today', 'week', 'month'] as const) {
      expect(after.periods[p].t.quotes).toBe(s.periods[p].t.quotes + 1);
      expect(after.periods[p].sources[quote.sourceId]).toBe(s.periods[p].sources[quote.sourceId] + 1);
    }
    expect(after.feed[0]).toBe(quote);
    const survey = randomEvent(cat, Date.now(), () => 0.8);
    expect(survey.kind).toBe('survey');
    expect(applyEvent(after, survey).periods.week.t.surveys).toBe(after.periods.week.t.surveys + 1);
  });

  it('puts the hub, the designs, the crews and the lead sources in the world', () => {
    const w = worldNodes(cat, initialState(cat, noon), 'week');
    expect(w.hub.label).toBe('Hollin showroom');
    expect(w.designs.map((d) => d.rank)).toEqual([1, 2]);
    expect(w.crews.map((c) => c.id)).toEqual(CREWS.map((c) => c.id));
    expect(w.sources.map((s) => s.pic)).toEqual(SOURCES.map((s) => s.id));
  });
});
