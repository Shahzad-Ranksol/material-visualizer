/**
 * Where two pictures of one place differ: the fence that changes between two fencing scenes (each a
 * design the client pictured in the same garden). Their generator also redrew the rest a little
 * (foliage, gravel), so only a smoothed difference well above that counts, closed into one region
 * and feathered. Fencing sweeps the new fence in over this region only; the rest cross-fades.
 *
 * `a` and `b` are RGBA pixels of the same size (`w` × `h`, about 192 px wide). Returns 0–1 per pixel.
 */
export const REGION_WIDTH = 192;

const box = (src: Float32Array, w: number, h: number, r: number): Float32Array => {
  // Box mean, edges clamped: rows then columns
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  const n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += src[y * w + Math.min(w - 1, Math.max(0, x + k))];
      tmp[y * w + x] = s / n;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += tmp[Math.min(h - 1, Math.max(0, y + k)) * w + x];
      out[y * w + x] = s / n;
    }
  }
  return out;
};

const threshold = (a: Float32Array, t: number) => a.map((v) => (v > t ? 1 : 0));

export const changedRegion = (a: Uint8ClampedArray, b: Uint8ClampedArray, w: number, h: number): Float32Array => {
  const d = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const j = i * 4;
    d[i] = Math.max(Math.abs(a[j] - b[j]), Math.abs(a[j + 1] - b[j + 1]), Math.abs(a[j + 2] - b[j + 2]));
  }
  // Clearly changed (above the redraw's noise), then closed (grown 7 px, shrunk 4 px) so the gaps
  // between boards and a wall in a colour close to the boards it replaces join one region, feathered
  let m = threshold(box(d, w, h, 2), 30);
  m = threshold(box(m, w, h, 7), 0.02);
  m = threshold(box(m, w, h, 4), 0.98);
  return box(m, w, h, 3);
};
