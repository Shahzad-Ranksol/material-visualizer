import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { SRGB8_TO_LINEAR, linearToSrgb } from '../services/renderer/colorSpace';
import { SCENES } from '../scenes/scenes';
import { applyFactors, applyGain, calmRim, glossStreaks, LIGHT_REFINE, levelLight, lightGain, lightMirrored, matchFactors, neutraliseLight, shareOverlaps } from '../scenes/lightRefine';
import { effectiveMask, loadMask, loadRgba, ROOT } from './bakedPixels';

// npm run scenes:light [-- scene …] — per scene in LIGHT_REFINE (scenes/lightRefine.ts), moves the
// light Marigold left in its items' albedo into the shading: reads the scene's shading.png (as
// scripts/intrinsic/bake.py wrote it), writes shading.lit.png and points scenes/intrinsics.json at
// it; an item with `gloss` likewise gets reflection.lit.png from reflection.png. Always starts from shading.png, so a re-run gives the same result. Re-run after the scene's
// intrinsic bake (which points the index back at shading.png) or its masks change.

const pub = (url: string) => path.join(ROOT, 'public', url.split('?')[0]);
const indexPath = path.join(ROOT, 'scenes/intrinsics.json');
const index = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
const baked = JSON.parse(fs.readFileSync(path.join(ROOT, 'scenes/baked.json'), 'utf8'));
const wanted = process.argv.slice(2);

for (const [sceneId, items] of Object.entries(LIGHT_REFINE)) {
  if (wanted.length && !wanted.includes(sceneId)) continue;
  const entry = index[sceneId];
  if (!entry?.shadingScale) throw new Error(`${sceneId}: no baked light, run npm run scenes:intrinsic -- ${sceneId}`);
  const base = `/scenes/${sceneId}/shading.png`;
  const out = `/scenes/${sceneId}/shading.lit.png`;
  const scale: number = entry.shadingScale;
  const scene = SCENES.find((s) => s.id === sceneId);
  if (!scene) throw new Error(`no scene ${sceneId}`);
  const photo = await loadRgba(scene.photo);
  const { width: w, height: h } = photo;
  const read = async (url: string, k: number) => {
    const { data, info } = await sharp(fs.readFileSync(pub(url))).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    if (info.width !== w || info.height !== h) throw new Error(`${url} is ${info.width}×${info.height}, the photo ${w}×${h}`);
    const lin = new Float32Array(w * h * 3);
    for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) lin[i * 3 + c] = SRGB8_TO_LINEAR[data[i * info.channels + c]] / k;
    return lin;
  };
  const shading = await read(base, scale);
  const reflection = await read(`/scenes/${sceneId}/reflection.png`, 1);
  const layers = { width: w, height: h, photo: photo.data, shading, reflection };
  // Every item's gain from the unrefined light, then all applied: items don't feed each other
  const gains: Float32Array[] = [];
  const streaks: Float32Array[] = [];
  const groups = new Map<string, Float32Array[]>();
  const neutral: Array<[Float32Array, number]> = [];
  const levels: Array<[string, Float32Array, number]> = [];
  const masks: Record<string, Float32Array> = {};
  for (const itemId of Object.keys(items)) {
    if (!baked[sceneId]?.items[itemId]) throw new Error(`${sceneId}/${itemId} is not baked`);
    masks[itemId] = await effectiveMask(baked[sceneId].items[itemId], w, h);
  }
  const rim = Math.max(0, ...Object.values(items).map((o) => o.rim ?? 0));
  const walls = Object.keys(items).filter((id) => items[id].rim !== undefined).map((id) => masks[id]);
  shareOverlaps(walls);
  for (const [itemId, opts] of Object.entries(items)) {
    const item = baked[sceneId].items[itemId];
    const mask = masks[itemId];
    const occluder = item.occluder ? await loadMask(item.occluder, w, h) : null;
    if (opts.match) groups.set(opts.match, [...(groups.get(opts.match) ?? []), mask]);
    if (opts.neutral) neutral.push([mask, opts.neutral]);
    if (opts.level) levels.push([itemId, mask, opts.level]);
    const gain = lightGain(layers, mask, occluder, opts);
    let lo = Infinity;
    let hi = 0;
    for (const g of gain) if (g !== 1) [lo, hi] = [Math.min(lo, g), Math.max(hi, g)];
    if (hi > 0) console.log(`${sceneId}/${itemId}: gain ${lo.toFixed(2)}–${hi.toFixed(2)}`);
    gains.push(gain);
    if (opts.gloss) {
      const extra = glossStreaks(layers, mask, opts.gloss);
      console.log(`${sceneId}/${itemId}: reflection streaks on ${extra.reduce((c, v) => c + (v > 0.005 ? 1 : 0), 0)} px`);
      streaks.push(extra);
    }
  }
  for (const g of gains) applyGain(shading, g);
  // The item's light where a mirror shows it
  for (const [itemId, { mirrored }] of Object.entries(items)) {
    if (!mirrored) continue;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%"/>${mirrored.map((q) => `<polygon points="${q.map((p) => p.join(',')).join(' ')}" fill="#fff"/>`).join('')}</svg>`;
    const { data, info } = await sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    lightMirrored(layers, masks[itemId], Float32Array.from({ length: w * h }, (_, i) => (data[i * info.channels] > 127 ? 1 : 0)));
    console.log(`${sceneId}/${itemId}: light in ${mirrored.length} mirror(s)`);
  }
  // Grey light where it is grey in truth
  for (const [mask, strength] of neutral) neutraliseLight(shading, mask, strength);
  if (neutral.length) console.log(`${sceneId}: light neutralised over ${neutral.length} item(s)`);
  // …at the level it has in truth
  for (const [itemId, mask, level] of levels) console.log(`${sceneId}/${itemId}: light to ${level} (×${levelLight(shading, mask, level).toFixed(2)})`);
  // …and no glow round the objects before it
  if (rim) {
    const all = new Float32Array(w * h);
    for (const m of walls) for (let i = 0; i < all.length; i++) all[i] = Math.min(1, all[i] + m[i]);
    const held = Object.keys(items).filter((id) => items[id].rim).map((id) => masks[id]);
    for (const light of [shading, reflection]) {
      const calm = light.slice();
      calmRim(calm, all, w, h, rim);
      for (let i = 0; i < all.length; i++) {
        const k = Math.min(1, held.reduce((t, m) => t + m[i], 0));
        if (k > 0) for (let c = 0; c < 3; c++) light[i * 3 + c] += (calm[i * 3 + c] - light[i * 3 + c]) * k;
      }
    }
    console.log(`${sceneId}: light held to the wall's own within ${rim} px of its edges`);
  }
  // Then each match group to one median light
  for (const [group, masks] of groups) {
    const factors = matchFactors(shading, masks);
    masks.forEach((m, k) => applyFactors(shading, m, factors[k]));
    console.log(`${sceneId}: ${group} matched, factors ${factors.map((f) => f.map((v) => v.toFixed(2)).join('/')).join('  ')}`);
  }
  const encode = async (lin: Float32Array, k: number, url: string) => {
    const rgb = Buffer.alloc(w * h * 3);
    for (let i = 0; i < w * h * 3; i++) rgb[i] = Math.round(linearToSrgb(lin[i] * k) * 255);
    await sharp(rgb, { raw: { width: w, height: h, channels: 3 } }).png().toFile(pub(url));
  };
  if (streaks.length || rim) {
    for (const e of streaks) for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) reflection[i * 3 + c] += e[i];
    const reflOut = `/scenes/${sceneId}/reflection.lit.png`;
    await encode(reflection, 1, reflOut);
    entry.reflection = reflOut;
  } else entry.reflection = `/scenes/${sceneId}/reflection.png`;
  const rgb = Buffer.alloc(w * h * 3);
  let clipped = 0;
  for (let i = 0; i < w * h * 3; i++) {
    const v = shading[i] * scale;
    if (v > 1) clipped++;
    rgb[i] = Math.round(linearToSrgb(v) * 255);
  }
  await sharp(rgb, { raw: { width: w, height: h, channels: 3 } }).png().toFile(pub(out));
  entry.shading = out;
  console.log(`${sceneId}: wrote ${out} (${((clipped / rgb.length) * 100).toFixed(2)}% clipped)`);
}
// (keys stay in the order bake.py sorted them)
fs.writeFileSync(indexPath, JSON.stringify(index, null, 2) + '\n');
