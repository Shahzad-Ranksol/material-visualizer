import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APPS } from '../../apps/registry';
import { adminPaletteFor, adminVars } from '../../components/admin/adminTheme';

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('admin palette', () => {
  it('is Native Coast’s for the kitchen, the customer pages’ for the others', () => {
    expect(adminPaletteFor(APPS.kitchen).css.page).toBe('#1a0a0e');
    expect(adminPaletteFor(APPS.fencing).css.page).toBe('#f6f3ec');
    expect(adminPaletteFor(APPS.bathroom)).toBe(adminPaletteFor(APPS.fencing));
  });

  it('keeps the kitchen’s text readable on its background (4.5:1)', () => {
    const { css: c, chart } = adminPaletteFor(APPS.kitchen);
    const pairs: [string, string][] = [
      ...[c.ink, c.soft, c.accent].flatMap((t) => [c.page, c.card, c.mist].map((b): [string, string] => [t, b])),
      [c['action-ink'], c.action], [c['action-ink'], c['action-hover']],
      [c['panel-ink'], c.panel], [c['panel-accent'], c.panel],
      [c.up, c['up-bg']], [c.down, c['down-bg']],
      ...[c['stage-ink'], c.hot, c['hot-soft'], c.gold, c.live, c.fall].map((t): [string, string] => [t, c.glass]),
      ['#ffffff', c['hot-fill']],
      [chart.barInk, chart.bar], [chart.lastBarInk, chart.lastBar],
    ];
    for (const [text, background] of pairs) expect(contrast(text, background), `${text} on ${background}`).toBeGreaterThanOrEqual(4.5);
  });

  it('has a Tailwind colour in index.html for every custom property', () => {
    const html = readFileSync('index.html', 'utf8');
    for (const name of Object.keys(adminVars(adminPaletteFor(APPS.kitchen)))) expect(html).toContain(`'${name.replace('--admin-', '')}'`);
  });
});
