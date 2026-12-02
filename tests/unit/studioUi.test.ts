import { describe, expect, it } from 'vitest';
import { emptyMask } from '../../services/areaMaskOps';
import { maskBounds, placePopover, unionBounds } from '../../components/studio/geometry';

describe('maskBounds', () => {
  it('is the box of the painted pixels, or null for an empty mask', () => {
    const m = emptyMask(20, 10);
    expect(maskBounds(m)).toBeNull();
    for (let y = 2; y < 6; y++) for (let x = 5; x < 12; x++) m.alpha[y * 20 + x] = 255;
    expect(maskBounds(m)).toEqual({ x: 5, y: 2, w: 7, h: 4 });
  });

  it('unions boxes', () => {
    expect(unionBounds([{ x: 0, y: 5, w: 10, h: 10 }, { x: 20, y: 0, w: 5, h: 5 }])).toEqual({ x: 0, y: 0, w: 25, h: 15 });
    expect(unionBounds([])).toBeNull();
  });
});

describe('placePopover', () => {
  const container = { w: 1000, h: 600 };
  const size = { w: 300, h: 400 };

  it('sits right of the area when it fits, vertically centred on it', () => {
    const p = placePopover({ x: 100, y: 200, w: 200, h: 100 }, container, size);
    expect(p.side).toBe('right');
    expect(p.left).toBe(312);
    expect(p.top).toBe(50);
  });

  it('flips left when the right side has no room', () => {
    const p = placePopover({ x: 600, y: 200, w: 300, h: 100 }, container, size);
    expect(p.side).toBe('left');
    expect(p.left + size.w).toBeLessThanOrEqual(600);
  });

  it('goes below or above a full-width area, and always stays inside the container', () => {
    const p = placePopover({ x: 0, y: 0, w: 1000, h: 150 }, { w: 1000, h: 700 }, size);
    expect(p.side).toBe('bottom');
    for (const anchor of [{ x: 0, y: 0, w: 1000, h: 600 }, { x: 950, y: 550, w: 50, h: 50 }, { x: -20, y: -20, w: 30, h: 30 }]) {
      const q = placePopover(anchor, container, size);
      expect(q.left).toBeGreaterThanOrEqual(0);
      expect(q.top).toBeGreaterThanOrEqual(0);
      expect(q.left + size.w).toBeLessThanOrEqual(container.w);
      expect(q.top + size.h).toBeLessThanOrEqual(container.h);
    }
  });

  it('points its notch at the middle of the area, kept on the card', () => {
    const p = placePopover({ x: 100, y: 500, w: 200, h: 80 }, container, size);
    expect(p.side).toBe('right');
    // The area's middle is at y 540; the card is clamped up to the bottom, so the notch is low on it
    expect(p.notch).toBeGreaterThan(size.h / 2);
    expect(p.notch).toBeLessThanOrEqual(size.h - 16);
  });
});
