import { luminance, SRGB8_TO_LINEAR as SRGB } from '../services/renderer/colorSpace';

/**
 * Moves light the intrinsic model left in an item's albedo into its shading
 * (npm run scenes:light, scripts/lightRefine.ts).
 *
 * Marigold works at 1024 px and splits light from colour by what it has learned. On a white tiled
 * splashback it keeps the under-cabinet light pools and the falloff toward the hood partly as the
 * tiles' own colour. On a marble top it does the same with the toaster's contact shadow and
 * reflection. A new finish replaces the albedo, so that light went with the old material. Here,
 * per item, the albedo's smooth brightness (a masked Gaussian blur of its log luminance, relative to
 * the item's median) is treated as light: the shading is multiplied by it, so the albedo left over
 * is flat at that scale. Detail finer than `sigma` (grain, grout, veins) stays the material's.
 * With `near`, only the band within that many px of the item's occluders (the objects standing on
 * it) is corrected, for a surface whose large-scale variation is real colour (marble veins).
 *
 * `contrast` then expands the item's whole light (shading × gain) around its median: the photo is
 * tone-mapped, so on near-white tile the bright end is compressed and the pools under the lights
 * were stronger than its pixels say; on a dark new finish they would read too faint.
 *
 * `gloss` is for a polished floor: its mirror reflections (the far doorway, the oven, cabinet edges)
 * are vertical streaks in the picture, which Marigold also keeps as the floor's colour. The
 * albedo blurred along the vertical (`along` px) keeps them and averages out the diagonal boards;
 * what stands brighter than that blurred again across (`across` px) is moved into the reflection
 * layer, which a glossy finish keeps (scaled by its gloss) and a matte one mostly drops.
 */
export interface LightRefine {
  // Gaussian sigma in photo px: variation broader than this is light
  sigma: number;
  // Only within this many px of the occluder, fading out
  near?: number;
  // Limit on the gain either way (default 3)
  maxGain?: number;
  // Exponent on the item's light relative to its median (1 = as measured)
  contrast?: number;
  // Polished floor: reflection streaks moved from the albedo into the reflection layer
  gloss?: { along: number; across: number };
  // Cabinet fronts: the gaps between doors and drawers (a dark slot with a lit edge) carried into
  // the shading, so a new paint keeps them; grain, fainter than `threshold`, stays the material's.
  // `strength` scales them (a gap reads fainter on a dark paint than on pale oak)
  lines?: { sigma: number; threshold: number; strength?: number };
  // Items sharing a `match` group get the same median light (per channel): a paint across the
  // wall cabinets, the larders and the island then reads as one colour, as in the client's
  // references, where the photo's own light left the island darker and warmer than the run behind
  match?: string;
  // A patterned floor lit along its edges (an LED strip under the plinths): its brightness is
  // averaged (Gaussian `sigma`) only among pixels at the same distance from the item's edge, in
  // bands `width` px wide out to `range` px, and plainly beyond that. The glow's falloff from the
  // plinth survives; the boards' pattern, at every distance alike, averages out. Replaces the
  // plain blur of `sigma` above.
  bands?: { width: number; range: number; sigma: number };
  // Light that is grey in truth (an overcast sky) but which Marigold tinted with the item's own
  // colour (cedar's orange kept partly as warm light): over the item, the shading's colour goes
  // toward grey by this much (1 = fully), its brightness kept, so a white paint reads white
  neutral?: number;
  // The item's median light (luminance) set to this level, its variation kept: for a surface
  // whose own darkness Marigold took partly for shadow (the picket fence's cedar, lit 0.49 where
  // the house's white wall in the same overcast light is 0.69), which held a white paint at grey.
  // Applied after `neutral`
  level?: number;
  // A plain wall: within this many px of the objects before it, its light and reflection are held
  // at most at the wall's own a little further out. The photo's sharpening leaves a bright line
  // round every object, and the light model spreads a lamp's or a cushion's onto the wall: on a
  // strong paint that glowed. Shadows, darker than the wall, stay. Such items also share the
  // pixels along a join between them, which two whole masks would light twice (a white line
  // where the ceiling meets the wall)
  rim?: number;
  // Where a mirror shows this item (polygons, photo px): the light model takes a mirror for a dark sheet
  // and its whole picture, old paint and all, for reflection. There the light is worked out from the
  // photo instead, by the paint the item had (its median albedo), and the reflection is none
  mirrored?: number[][][];
}

// A gap between oak fronts is a dark slot or a lit edge a few px wide, 8%+ off the wood around it
// (log luminance); the grain beside it mostly stays under that
const FRONT_LINES = { sigma: 2.5, threshold: 0.08, strength: 1.5 };
// The Classic kitchen's shaker frames: finer bevels on paler paint, so fainter lines, carried harder
const SHAKER_LINES = { sigma: 2, threshold: 0.05, strength: 2.2 };

// Per scene, per item
export const LIGHT_REFINE: Record<string, Record<string, LightRefine>> = {
  // The picket fence under an overcast sky: the house's white wall has grey light (169/171/172),
  // the cedar a warm one (154/146/136) — its own colour, which turned a white paint cream — and
  // dimmer (0.49 against the wall's 0.69, the hedge beside it shading it a little: 0.65)
  fencing: {
    'left-fence': { sigma: 0, neutral: 1, level: 0.65 },
    'right-fence': { sigma: 0, neutral: 1, level: 0.65 },
  },
  // The paint rooms, lit by amber lamps: a camera (and an eye in the room) takes most of that amber
  // for the lamps', so a white reads white and a blue blue; the rest of it, and every pool of
  // light and shadow, stays
  // (0 on the ceiling: held, the light round its small spots read as a smudge)
  'paint-bedroom': {
    walls: { sigma: 0, neutral: 0.72, level: 0.72, rim: 7 },
    'feature-wall': { sigma: 0, neutral: 0.72, level: 0.68, rim: 7 },
    'media-wall': { sigma: 0, neutral: 0.72, level: 0.62, rim: 5 },
    ceiling: { sigma: 0, neutral: 0.72, level: 0.66, rim: 0 },
  },
  'paint-living': {
    // The window wall stands in more shadow than the fireplace's: both lifted alike, that stays
    walls: { sigma: 0, neutral: 0.72, level: 0.502, rim: 14 },
    // (its mouldings are its own light: not held)
    fireplace: { sigma: 0, neutral: 0.72, level: 0.69, rim: 0 },
    'fireplace-wall': { sigma: 0, neutral: 0.72, level: 0.655, rim: 14 },
    'feature-wall': { sigma: 0, neutral: 0.72, level: 0.66, rim: 14 },
    ceiling: { sigma: 0, neutral: 0.72, level: 0.6, rim: 14 },
  },
  // The terracotta kitchen: sun through the window on clay-coloured plaster, whose warmth Marigold kept
  // partly as light; the back wall stays in more shadow than the sunlit pier and the door's wall
  // (`contrast` under 1: the sun on it, lifted with the rest, went flat and white)
  'paint-kitchen': {
    walls: { sigma: 0, neutral: 0.72, level: 0.45, contrast: 0.75, rim: 7 },
    'window-wall': { sigma: 0, neutral: 0.72, level: 0.45, contrast: 0.6, rim: 7 },
    'feature-wall': { sigma: 0, neutral: 0.72, level: 0.58, contrast: 0.8, rim: 7 },
    ceiling: { sigma: 0, neutral: 0.72, level: 0.55, rim: 0 },
  },
  // The bathroom: the ceiling, the back wall and the column show in its two mirrors
  'paint-bathroom': {
    walls: { sigma: 0, neutral: 0.72, level: 0.56, contrast: 0.85, rim: 7, mirrored: [[[1776, 331], [1831, 331], [1831, 852], [1776, 852]]] },
    'feature-wall': { sigma: 0, neutral: 0.72, level: 0.45, contrast: 0.7, rim: 7 },
    pillar: { sigma: 0, neutral: 0.72, level: 0.5, contrast: 0.65, rim: 7, mirrored: [[[1635, 85], [1777, 85], [1777, 874], [1635, 874]]] },
    ceiling: { sigma: 0, neutral: 0.72, level: 0.55, rim: 0, mirrored: [[[1005, 436], [1154, 436], [1154, 562], [1005, 562]], [[1720, 40], [1831, 40], [1831, 332], [1776, 332], [1776, 86], [1720, 86]]] },
  },
  // The Classic kitchen's painted fronts, one light level and colour (its paints are fitted
  // against this light: npm run finishes:fromref after a change)
  kitchen: {
    // …and, as on the Galley's fronts, the shaker frames' bevels and the gaps between doors carried
    // into the light (on a dark paint they had faded to almost nothing, the doors read flat)
    'wall-cabinets': { sigma: 0, match: 'fronts', lines: SHAKER_LINES },
    'tall-units': { sigma: 0, match: 'fronts', lines: SHAKER_LINES },
    canopy: { sigma: 0, match: 'fronts', lines: SHAKER_LINES },
    'base-cabinets': { sigma: 0, match: 'fronts', lines: SHAKER_LINES },
    island: { sigma: 0, match: 'fronts', lines: SHAKER_LINES },
  },
  // The Modern kitchen: the LED strip under the plinths glowing on the floor, the sun from the
  // window on the right-hand worktop and the plant's shadows on the wall by it
  'kitchen-modern': {
    floor: { sigma: 0, bands: { width: 3, range: 60, sigma: 40 }, contrast: 1.5 },
    worktop: { sigma: 8, contrast: 1.6 },
    splashback: { sigma: 8, contrast: 1.4 },
  },
  'kitchen-galley': {
    // The light pools under the wall cabinets and the run darkening toward the hood, as strong as
    // they look on the white tile
    splashback: { sigma: 10, contrast: 1.8 },
    // The lit underside of the wall cabinets around its downlights; on every front, the gaps
    // between its doors and drawers and the pantry's door frames
    'wall-cabinets': { sigma: 8, lines: FRONT_LINES },
    'tall-units': { sigma: 0, lines: FRONT_LINES },
    'base-cabinets': { sigma: 0, lines: FRONT_LINES },
    island: { sigma: 0, lines: FRONT_LINES },
    // The toaster's, the vase's and the tap's contact shadows and reflections; the veins stay
    worktop: { sigma: 3, near: 18 },
    // The polished herringbone's reflections of the doorway, the oven and the cabinet edges
    floor: { sigma: 0, gloss: { along: 10, across: 16 } },
  },
};

export interface LightLayers {
  width: number;
  height: number;
  // The photo, 8-bit sRGB RGBA
  photo: ArrayLike<number>;
  // Linear RGB, 3 floats per pixel (1 = a white sheet's light)
  shading: Float32Array;
  reflection: Float32Array;
}

/** Separable Gaussian blur of `values` weighted by `weight` (normalised convolution); `sigmaY` defaults to `sigma`, 0 = none. */
export const maskedBlur = (values: Float32Array, weight: Float32Array, w: number, h: number, sigma: number, sigmaY = sigma): Float32Array => {
  const kernel = (sg: number) => {
    const r = sg > 0 ? Math.max(1, Math.ceil(sg * 3)) : 0;
    const k = new Float32Array(2 * r + 1);
    for (let i = -r; i <= r; i++) k[i + r] = sg > 0 ? Math.exp((-i * i) / (2 * sg * sg)) : 1;
    return { r, k };
  };
  const kx = kernel(sigma);
  const ky = kernel(sigmaY);
  const pass = (src: Float32Array, horizontal: boolean) => {
    const { r, k } = horizontal ? kx : ky;
    if (!r) return src;
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let s = 0;
        for (let d = -r; d <= r; d++) {
          const xx = horizontal ? x + d : x;
          const yy = horizontal ? y : y + d;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          s += src[yy * w + xx] * k[d + r];
        }
        out[y * w + x] = s;
      }
    return out;
  };
  const wv = new Float32Array(w * h);
  for (let i = 0; i < wv.length; i++) wv[i] = values[i] * weight[i];
  const num = pass(pass(wv, true), false);
  const den = pass(pass(weight, true), false);
  const out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = den[i] > 1e-6 ? num[i] / den[i] : 0;
  return out;
};

/** Distance in px (chamfer 3-4, /3) from each pixel to the nearest pixel where `seed` ≥ 0.5. */
export const distanceTo = (seed: Float32Array, w: number, h: number): Float32Array => {
  const INF = 1e9;
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = seed[i] >= 0.5 ? 0 : INF;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (x > 0) d[i] = Math.min(d[i], d[i - 1] + 3);
      if (y > 0) {
        d[i] = Math.min(d[i], d[i - w] + 3);
        if (x > 0) d[i] = Math.min(d[i], d[i - w - 1] + 4);
        if (x < w - 1) d[i] = Math.min(d[i], d[i - w + 1] + 4);
      }
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (x < w - 1) d[i] = Math.min(d[i], d[i + 1] + 3);
      if (y < h - 1) {
        d[i] = Math.min(d[i], d[i + w] + 3);
        if (x < w - 1) d[i] = Math.min(d[i], d[i + w + 1] + 4);
        if (x > 0) d[i] = Math.min(d[i], d[i + w - 1] + 4);
      }
    }
  for (let i = 0; i < d.length; i++) d[i] /= 3;
  return d;
};

/**
 * The item's light correction: per pixel the factor its shading is multiplied by (1 outside the
 * item). `mask` is where the item paints (parts × (1 − occluder), 0–1); `occluder` is what stands
 * in front of it (for `near`).
 */
/** Log luminance of the item's albedo ((photo − reflection) / shading) and where it is valid. */
const logAlbedo = (layers: LightLayers, mask: Float32Array) => {
  const { width: w, height: h, photo, shading, reflection } = layers;
  const n = w * h;
  const logA = new Float32Array(n);
  const weight = new Float32Array(n);
  let count = 0;
  for (let i = 0; i < n; i++) {
    if (mask[i] < 0.5) continue;
    const p = luminance(SRGB[photo[i * 4]], SRGB[photo[i * 4 + 1]], SRGB[photo[i * 4 + 2]]);
    const r = luminance(reflection[i * 3], reflection[i * 3 + 1], reflection[i * 3 + 2]);
    const s = luminance(shading[i * 3], shading[i * 3 + 1], shading[i * 3 + 2]);
    const a = Math.max(p - r, 0) / Math.max(s, 1e-3);
    if (a <= 1e-4) continue;
    logA[i] = Math.log(a);
    weight[i] = 1;
    count++;
  }
  return { logA, weight, count };
};

/** Median of `values` where `weight` is set. */
const medianWhere = (values: Float32Array, weight: Float32Array) => {
  const samples: number[] = [];
  for (let i = 0; i < values.length; i++) if (weight[i]) samples.push(values[i]);
  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length / 2)];
};

export const lightGain = (layers: LightLayers, mask: Float32Array, occluder: Float32Array | null, opts: LightRefine): Float32Array => {
  const { width: w, height: h, shading } = layers;
  const n = w * h;
  const gain = new Float32Array(n).fill(1);
  if (opts.sigma <= 0 && !opts.contrast && !opts.lines && !opts.bands) return gain;
  const { logA, weight, count } = logAlbedo(layers, mask);
  if (count < 16) return gain;
  const lines = opts.lines ? frontLines(logA, weight, w, h, opts.lines) : null;
  // The reference level is the median of the smoothed albedo, on the same footing as what it is
  // compared with (a raw median of a two-tone grain would sit on one tone, the blur between them)
  const smooth = opts.bands ? bandBlur(logA, weight, w, h, opts.bands) : opts.sigma > 0 ? maskedBlur(logA, weight, w, h, opts.sigma) : new Float32Array(n);
  const median = opts.sigma > 0 || opts.bands ? medianWhere(smooth, weight) : 0;
  const near = opts.near && occluder ? distanceTo(occluder, w, h) : null;
  const max = Math.log(opts.maxGain ?? 3);
  for (let i = 0; i < n; i++) {
    if (mask[i] <= 0) continue;
    let k = mask[i];
    if (near) k *= Math.max(0, 1 - near[i] / opts.near!);
    if (k <= 0) continue;
    const g = Math.min(max, Math.max(-max, smooth[i] - median));
    gain[i] = Math.exp(g * k);
  }
  if (opts.contrast && opts.contrast !== 1) {
    // The item's whole light, log, its smooth part only (the shading is smooth already)
    const light = new Float32Array(n);
    for (let i = 0; i < n; i++)
      if (weight[i]) light[i] = Math.log(Math.max(1e-4, luminance(shading[i * 3], shading[i * 3 + 1], shading[i * 3 + 2]) * gain[i]));
    const mid = medianWhere(light, weight);
    for (let i = 0; i < n; i++) {
      if (mask[i] <= 0 || !weight[i]) continue;
      const e = Math.min(max, Math.max(-max, (opts.contrast - 1) * (light[i] - mid)));
      gain[i] *= Math.exp(e * mask[i]);
    }
  }
  if (lines) for (let i = 0; i < n; i++) if (lines[i] && mask[i] > 0) gain[i] *= Math.exp(Math.min(max, Math.max(-max, lines[i])) * mask[i]);
  return gain;
};

/** `values` averaged within bands of equal distance from the weighted area's edge (see `bands`). */
export const bandBlur = (values: Float32Array, weight: Float32Array, w: number, h: number, opts: { width: number; range: number; sigma: number }): Float32Array => {
  const outside = new Float32Array(w * h);
  for (let i = 0; i < outside.length; i++) outside[i] = weight[i] ? 0 : 1;
  const dist = distanceTo(outside, w, h);
  const bands = Math.ceil(opts.range / opts.width);
  const band = (i: number) => Math.min(bands, Math.floor(dist[i] / opts.width));
  const out = new Float32Array(w * h);
  for (let b = 0; b <= bands; b++) {
    const wb = new Float32Array(w * h);
    let any = false;
    for (let i = 0; i < wb.length; i++) if (weight[i] && band(i) === b) [wb[i], any] = [weight[i], true];
    if (!any) continue;
    const blurred = maskedBlur(values, wb, w, h, opts.sigma);
    for (let i = 0; i < wb.length; i++) if (wb[i]) out[i] = blurred[i];
  }
  return out;
};

/**
 * The albedo's fine structure (log, relative to a `sigma` blur) where it stands out by more than
 * `threshold`, fading in up to twice that: the slots and lit edges between fronts, not the grain.
 */
export const frontLines = (logA: Float32Array, weight: Float32Array, w: number, h: number, opts: { sigma: number; threshold: number; strength?: number }): Float32Array => {
  const base = maskedBlur(logA, weight, w, h, opts.sigma);
  const out = new Float32Array(w * h);
  const t = opts.threshold;
  // The item's own outline is no line to carry: its rim pixels are part background
  const outside = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) outside[i] = weight[i] ? 0 : 1;
  const rim = distanceTo(outside, w, h);
  for (let i = 0; i < out.length; i++) {
    if (!weight[i] || rim[i] <= 2) continue;
    const d = logA[i] - base[i];
    const k = Math.min(1, Math.max(0, (Math.abs(d) - t) / t));
    out[i] = d * k * k * (3 - 2 * k) * (opts.strength ?? 1);
  }
  return out;
};

/**
 * A polished floor's reflection streaks, as linear light to add to the reflection layer (0
 * outside the item); the albedo they leave is the floor's own (see `gloss` above).
 */
export const glossStreaks = (layers: LightLayers, mask: Float32Array, gloss: { along: number; across: number }): Float32Array => {
  const { width: w, height: h, photo } = layers;
  const n = w * h;
  const extra = new Float32Array(n);
  const { logA, weight, count } = logAlbedo(layers, mask);
  if (count < 16) return extra;
  const vertical = maskedBlur(logA, weight, w, h, 1, gloss.along);
  const base = maskedBlur(vertical, weight, w, h, gloss.across, gloss.along);
  // Board-to-board tone left after the vertical blur is below this (log units)
  const FLOOR = 0.015;
  for (let i = 0; i < n; i++) {
    if (!weight[i] || mask[i] <= 0) continue;
    const s = vertical[i] - base[i] - FLOOR;
    if (s <= 0) continue;
    const p = luminance(SRGB[photo[i * 4]], SRGB[photo[i * 4 + 1]], SRGB[photo[i * 4 + 2]]);
    extra[i] = p * (1 - Math.exp(-s)) * mask[i];
  }
  return extra;
};

/**
 * Per item of a `match` group, the per-channel factor that brings its median light (over its mask)
 * to the median over all the group's items' pixels together.
 */
export const matchFactors = (shading: Float32Array, masks: Float32Array[]): [number, number, number][] => {
  const median = (v: number[]) => (v.sort((a, b) => a - b), v[v.length >> 1]);
  const per = masks.map((m) => [0, 1, 2].map((c) => {
    const v: number[] = [];
    for (let i = 0; i < m.length; i++) if (m[i] >= 0.9) v.push(shading[i * 3 + c]);
    return v;
  }));
  const all = [0, 1, 2].map((c) => median(per.flatMap((p) => p[c])));
  return per.map((p) => [0, 1, 2].map((c) => (p[c].length ? all[c] / median(p[c]) : 1)) as [number, number, number]);
};

/** Multiplies the shading by per-channel factors where `mask` is set (by its alpha), in place. */
export const applyFactors = (shading: Float32Array, mask: Float32Array, f: [number, number, number]) => {
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] <= 0) continue;
    for (let c = 0; c < 3; c++) shading[i * 3 + c] *= f[c] ** mask[i];
  }
};

/** Multiplies the shading by the gain, in place. */
export const applyGain = (shading: Float32Array, gain: Float32Array) => {
  for (let i = 0; i < gain.length; i++) {
    if (gain[i] === 1) continue;
    for (let c = 0; c < 3; c++) shading[i * 3 + c] *= gain[i];
  }
};

/**
 * Scales the light over the item (by its alpha) so its median luminance, over its clearly-item
 * pixels, is `level`, in place. Returns the factor.
 */
export const levelLight = (shading: Float32Array, mask: Float32Array, level: number) => {
  const values: number[] = [];
  for (let i = 0; i < mask.length; i++) if (mask[i] > 0.5) values.push(luminance(shading[i * 3], shading[i * 3 + 1], shading[i * 3 + 2]));
  if (!values.length) return 1;
  values.sort((a, b) => a - b);
  const median = values[values.length >> 1];
  const factor = median > 1e-6 ? level / median : 1;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] <= 0) continue;
    const k = 1 + (factor - 1) * mask[i];
    for (let c = 0; c < 3; c++) shading[i * 3 + c] *= k;
  }
  return factor;
};

/** Moves the shading's colour toward grey (its luminance) by `strength` × the mask's alpha, in place. */
export const neutraliseLight = (shading: Float32Array, mask: Float32Array, strength: number) => {
  for (let i = 0; i < mask.length; i++) {
    const k = mask[i] * strength;
    if (k <= 0) continue;
    const L = luminance(shading[i * 3], shading[i * 3 + 1], shading[i * 3 + 2]);
    for (let c = 0; c < 3; c++) shading[i * 3 + c] += (L - shading[i * 3 + c]) * k;
  }
};

/**
 * The light on an item where a mirror shows it (`where`, 0–1), in place: the photo over the item's own
 * median albedo, per channel, taken where it is seen directly; no reflection left there.
 */
export const lightMirrored = (layers: LightLayers, mask: Float32Array, where: Float32Array) => {
  const { photo, shading, reflection } = layers;
  const lin = (i: number, c: number) => SRGB[photo[i * 4 + c]];
  const albedo = [0, 1, 2].map((c) => {
    const v: number[] = [];
    for (let i = 0; i < mask.length; i++) if (mask[i] > 0.9 && where[i] === 0) v.push(Math.max(0, lin(i, c) - reflection[i * 3 + c]) / Math.max(1e-3, shading[i * 3 + c]));
    v.sort((a, b) => a - b);
    return Math.max(0.01, v[v.length >> 1] ?? 1);
  });
  // Smooth: the old plaster's grain, and what little paint a pale spot had, are no light
  const seen = Float32Array.from(mask, (m, i) => (m > 0.9 ? where[i] : 0));
  for (let c = 0; c < 3; c++) {
    const light = maskedBlur(Float32Array.from(mask, (_, i) => (seen[i] ? lin(i, c) / albedo[c] : 0)), seen, layers.width, layers.height, 5);
    for (let i = 0; i < mask.length; i++) {
      const k = mask[i] > 0 && light[i] > 0 ? where[i] : 0;
      if (!k) continue;
      shading[i * 3 + c] += (light[i] - shading[i * 3 + c]) * k;
      reflection[i * 3 + c] *= 1 - k;
    }
  }
};

/** Scales masks down, in place, where together they cover a pixel more than once. */
export const shareOverlaps = (masks: Float32Array[]) => {
  if (!masks.length) return;
  for (let i = 0; i < masks[0].length; i++) {
    const sum = masks.reduce((t, m) => t + m[i], 0);
    if (sum > 1) for (const m of masks) m[i] /= sum;
  }
};

/**
 * Holds `light` (linear RGB), in place, within `reach` px of the edge of `mask` (all the walls
 * together) at most at the wall's own light beyond that, fading out from half the reach.
 */
export const calmRim = (light: Float32Array, mask: Float32Array, w: number, h: number, reach: number) => {
  const outside = mask.map((m) => (m < 0.5 ? 1 : 0));
  const dist = distanceTo(outside, w, h);
  const level = new Float32Array(w * h);
  for (let i = 0; i < level.length; i++) level[i] = luminance(light[i * 3], light[i * 3 + 1], light[i * 3 + 2]);
  const core = dist.map((d) => (d > reach ? 1 : 0));
  const wall = maskedBlur(level, core, w, h, reach * 0.7);
  // How much wall that was judged from: a narrow strip beside a window has none, and fades out
  const near = maskedBlur(core, new Float32Array(w * h).fill(1), w, h, reach * 0.7);
  for (let i = 0; i < level.length; i++) {
    if (mask[i] <= 0 || dist[i] > reach || wall[i] <= 0 || level[i] <= wall[i]) continue;
    const k = Math.min(1, (reach - dist[i]) / (reach / 2)) * Math.min(1, near[i] / 0.03);
    const f = 1 + (wall[i] / level[i] - 1) * k;
    for (let c = 0; c < 3; c++) light[i * 3 + c] *= f;
  }
};
