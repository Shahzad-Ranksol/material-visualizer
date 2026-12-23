import { describe, expect, it } from 'vitest';
import { changedRegion } from '../../components/studio/changedRegion';

// Two pictures of one garden: the same noisy redraw everywhere, a fence band that changes
const picture = (w: number, h: number, fence: [number, number, number] | null, seed: number) => {
  const px = new Uint8ClampedArray(w * h * 4);
  let s = seed;
  const noise = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) % 21) - 10;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const inFence = fence && y >= 40 && y < 60;
      const c = inFence ? fence! : [90, 140, 60];
      px[i] = c[0] + noise();
      px[i + 1] = c[1] + noise();
      px[i + 2] = c[2] + noise();
      px[i + 3] = 255;
    }
  }
  return px;
};

describe('changedRegion', () => {
  it('covers the changed fence and leaves the redrawn rest out', () => {
    const w = 96;
    const h = 96;
    const r = changedRegion(picture(w, h, [180, 110, 60], 1), picture(w, h, [30, 30, 30], 2), w, h);
    expect(r[50 * w + 48]).toBeGreaterThan(0.99); // inside the fence band
    expect(r[10 * w + 48]).toBe(0); // the lawn, redrawn with noise only
    expect(r[90 * w + 10]).toBe(0);
  });

  it('is empty for two pictures that differ only by noise', () => {
    const w = 64;
    const r = changedRegion(picture(w, w, null, 3), picture(w, w, null, 4), w, w);
    expect(Math.max(...r)).toBe(0);
  });
});
