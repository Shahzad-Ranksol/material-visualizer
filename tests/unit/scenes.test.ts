import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { emptyMask } from '../../services/areaMaskOps';
import { applyRecipeClip, hitTest, keepByColour, outlineRegion, polygonItemMask, trimBySaturation } from '../../scenes/recipeMask';
import { lookLayers } from '../../scenes/lookLayers';
import { SCENES } from '../../scenes/scenes';
import { materialsFor, STUDIO_MATERIALS } from '../../scenes/materials';
import { BAKED } from '../../scenes/baked';

const root = path.join(__dirname, '../..');

describe('recipe masks', () => {
  it('clip keeps only the polygon, subtract removes', () => {
    const m = emptyMask(10, 10);
    m.alpha.fill(255);
    const r = { clip: [{ xPct: 0, yPct: 0 }, { xPct: 0.5, yPct: 0 }, { xPct: 0.5, yPct: 1 }, { xPct: 0, yPct: 1 }] };
    const out = applyRecipeClip(m, { ...r, subtract: [[{ xPct: 0, yPct: 0 }, { xPct: 0.2, yPct: 0 }, { xPct: 0.2, yPct: 1 }, { xPct: 0, yPct: 1 }]] });
    expect(out.alpha[5 * 10 + 1]).toBe(0);
    expect(out.alpha[5 * 10 + 3]).toBe(255);
    expect(out.alpha[5 * 10 + 7]).toBe(0);
    expect(polygonItemMask(r, 10, 10).alpha[5 * 10 + 7]).toBe(0);
  });

  it('hit test prefers the smallest item under the point', () => {
    const big = emptyMask(4, 4);
    big.alpha.fill(255);
    const small = emptyMask(4, 4);
    small.alpha[0] = 255;
    const masks = [
      { id: 'wall', mask: big, area: 16 },
      { id: 'socket', mask: small, area: 1 },
    ];
    expect(hitTest(masks, 0.1, 0.1)).toBe('socket');
    expect(hitTest(masks, 0.9, 0.9)).toBe('wall');
    expect(hitTest([{ id: 'socket', mask: small, area: 1 }], 0.9, 0.9)).toBeNull();
  });
});

describe('scene catalogue', () => {
  it('every scene has a photo and unique items, and every item has finishes to offer', () => {
    for (const s of SCENES) {
      expect(fs.existsSync(path.join(root, 'public', s.photo)), s.photo).toBe(true);
      expect(new Set(s.items.map((i) => i.id)).size).toBe(s.items.length);
      for (const item of s.items) expect(materialsFor(s.collection ?? s.id, [item.role]).length, `${s.id}/${item.id}`).toBeGreaterThan(0);
    }
  });

  // (the fencing collection is the client's three colours: Cedar, Black and White)
  // (the paint app's is a paint maker's whole range: paint.test.ts)
  it('each scene collection has 3–24 materials and ids are unique', () => {
    for (const s of SCENES.filter((x) => x.collection !== 'paint')) {
      const n = STUDIO_MATERIALS.filter((m) => m.collection === (s.collection ?? s.id)).length;
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(24);
    }
    expect(new Set(STUDIO_MATERIALS.map((m) => m.id)).size).toBe(STUDIO_MATERIALS.length);
  });

  it('every baked item belongs to a scene, and its mask files exist', () => {
    for (const [sceneId, scene] of Object.entries(BAKED)) {
      const def = SCENES.find((s) => s.id === sceneId);
      expect(def, sceneId).toBeDefined();
      for (const [itemId, item] of Object.entries(scene!.items)) {
        expect(def!.items.some((i) => i.id === itemId), `${sceneId}/${itemId}`).toBe(true);
        expect(item.parts.length).toBeGreaterThan(0);
        for (const p of item.parts) expect(fs.existsSync(path.join(root, 'public', p.mask)), p.mask).toBe(true);
        if (item.occluder) expect(fs.existsSync(path.join(root, 'public', item.occluder))).toBe(true);
      }
    }
  });
});

describe('keepInside', () => {
  it('keeps the mask only inside the polygons', async () => {
    const { keepInside } = await import('../../scenes/recipeMask');
    const m = emptyMask(10, 10);
    m.alpha.fill(200);
    const out = keepInside(m, [[{ xPct: 0, yPct: 0 }, { xPct: 0.5, yPct: 0 }, { xPct: 0.5, yPct: 0.5 }, { xPct: 0, yPct: 0.5 }]]);
    expect(out.alpha[2 * 10 + 2]).toBe(200);
    expect(out.alpha[8 * 10 + 8]).toBe(0);
  });
});

describe('partitionParts', () => {
  it('gives each pixel wholly to the part covering it most, at the area alpha', async () => {
    const { partitionParts } = await import('../../scenes/recipeMask');
    const a = emptyMask(4, 1);
    const b = emptyMask(4, 1);
    const area = emptyMask(4, 1);
    area.alpha.set([255, 255, 120, 0]);
    a.alpha.set([128, 0, 120, 0]);
    b.alpha.set([127, 255, 0, 90]);
    const [pa, pb] = partitionParts([a, b], area);
    expect([...pa.alpha]).toEqual([255, 0, 120, 0]);
    // Nothing outside the area, and the soft outer edge stays soft
    expect([...pb.alpha]).toEqual([0, 255, 0, 0]);
  });
});

describe('colourMask', () => {
  it('keeps green pixels inside the region only', async () => {
    const { colourMask } = await import('../../scenes/recipeMask');
    // 4×1: green, beige, green, green — region covers the first three
    const rgba = new Uint8ClampedArray([60, 160, 50, 255, 200, 180, 150, 255, 70, 150, 60, 255, 60, 160, 50, 255]);
    const region = [[{ xPct: 0, yPct: 0 }, { xPct: 0.75, yPct: 0 }, { xPct: 0.75, yPct: 1 }, { xPct: 0, yPct: 1 }]];
    expect([...colourMask(rgba, 4, 1, region, { hueMin: 55, hueMax: 170, minSat: 0.3 }).alpha]).toEqual([255, 0, 255, 0]);
    // By brightness alone: only the beige pixel is brighter than 0.7
    expect([...colourMask(rgba, 4, 1, region, { minValue: 0.7 }).alpha]).toEqual([0, 255, 0, 0]);
  });

  it('spreads to nearby pixels of a looser range: a black bar takes its dark contact shadow', async () => {
    const { colourMask } = await import('../../scenes/recipeMask');
    // 1×12 column: lit floor, a dark warm contact shadow (rows 3–4), a neutral black bar (5–6),
    // warm shadow again (7), then lit floor; and a lone dark warm pixel far from the bar (10)
    const col: number[][] = [[150, 100, 60], [150, 100, 60], [150, 100, 60], [20, 12, 4], [18, 10, 3], [10, 10, 11], [9, 9, 10], [20, 12, 4], [150, 100, 60], [150, 100, 60], [20, 12, 4], [150, 100, 60]];
    const rgba = new Uint8ClampedArray(col.flatMap((c) => [...c, 255]));
    const region = [[{ xPct: 0, yPct: 0 }, { xPct: 1, yPct: 0 }, { xPct: 1, yPct: 1 }, { xPct: 0, yPct: 1 }]];
    const bar = { maxValue: 0.13, maxSat: 0.5 };
    expect([...colourMask(rgba, 1, 12, region, bar).alpha].map((a) => +(a > 0))).toEqual([0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0]);
    const spread = colourMask(rgba, 1, 12, region, { ...bar, spread: { radius: 2, range: { maxValue: 0.13 } } });
    expect([...spread.alpha].map((a) => +(a > 0))).toEqual([0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0]);
  });

  it('keeps only blobs with a saturated core: a brass knob, not cream paint in shadow', async () => {
    const { colourMask } = await import('../../scenes/recipeMask');
    // 30×12: a 6×6 knob at x 2–7 (rim at sat ~0.4, core at sat ~0.75) and a 6×6 patch of
    // shaded cream at x 18–23 (sat ~0.4 throughout); both are hue ~33°
    const w = 30;
    const h = 12;
    const rgba = new Uint8ClampedArray(w * h * 4).fill(255);
    const put = (x: number, y: number, [r, g, b]: number[]) => rgba.set([r, g, b, 255], (y * w + x) * 4);
    for (let y = 3; y < 9; y++)
      for (let x = 2; x < 8; x++) put(x, y, x > 2 && x < 7 && y > 3 && y < 8 ? [160, 115, 40] : [160, 132, 96]);
    for (let y = 3; y < 9; y++) for (let x = 18; x < 24; x++) put(x, y, [160, 132, 96]);
    const region = [[{ xPct: 0, yPct: 0 }, { xPct: 1, yPct: 0 }, { xPct: 1, yPct: 1 }, { xPct: 0, yPct: 1 }]];
    const blobs = { minArea: 8, maxArea: 700, maxAspect: 3 };
    const range = { hueMin: 15, hueMax: 60, minSat: 0.38 };
    // Without a core test both survive
    const loose = colourMask(rgba, w, h, region, { ...range, blobs });
    expect(loose.alpha[5 * w + 20]).toBe(255);
    const strict = colourMask(rgba, w, h, region, { ...range, blobs: { ...blobs, core: { minSat: 0.55, minShare: 0.1 } } });
    expect(strict.alpha[5 * w + 5]).toBe(255);
    expect(strict.alpha[5 * w + 2]).toBe(255); // the knob keeps its paler rim
    expect(strict.alpha[5 * w + 20]).toBe(0);
  });
});

describe('keepBlobs', () => {
  it('keeps compact pieces and drops long lines and specks', async () => {
    const { keepBlobs } = await import('../../scenes/recipeMask');
    const m = emptyMask(40, 20);
    for (let y = 2; y < 8; y++) for (let x = 2; x < 8; x++) m.alpha[y * 40 + x] = 255; // 6×6 knob
    for (let x = 10; x < 38; x++) m.alpha[15 * 40 + x] = 255; // a long groove line
    m.alpha[2 * 40 + 30] = 255; // a speck
    const out = keepBlobs(m, { minArea: 4, maxArea: 100, maxAspect: 3 });
    expect(out.alpha[4 * 40 + 4]).toBe(255);
    expect(out.alpha[15 * 40 + 20]).toBe(0);
    expect(out.alpha[2 * 40 + 30]).toBe(0);
  });
});

describe('openMask', () => {
  it('cuts a thin line off a knob it touches', async () => {
    const { openMask } = await import('../../scenes/recipeMask');
    const m = emptyMask(40, 20);
    for (let y = 4; y < 14; y++) for (let x = 4; x < 14; x++) m.alpha[y * 40 + x] = 255; // 10×10 knob
    for (let x = 13; x < 38; x++) m.alpha[9 * 40 + x] = 255; // a 1 px groove running out of it
    const out = openMask(m, 2);
    expect(out.alpha[9 * 40 + 9]).toBe(255);
    expect(out.alpha[9 * 40 + 25]).toBe(0);
  });
});

describe('design styles catalogue', () => {
  it('every group names real items, and every option belongs to a group', async () => {
    const { STYLE_GROUPS, STYLE_OPTIONS } = await import('../../scenes/styles');
    for (const g of STYLE_GROUPS) {
      const scene = SCENES.find((s) => s.id === g.sceneId);
      expect(scene, g.id).toBeDefined();
      for (const id of g.itemIds) expect(scene!.items.some((i) => i.id === id), `${g.id}/${id}`).toBe(true);
    }
    for (const o of STYLE_OPTIONS) expect(STYLE_GROUPS.some((g) => g.id === o.groupId), o.id).toBe(true);
  });

  it('every shipped style has its patch, and its items are its own group’s with existing masks', async () => {
    const { STYLE_BAKED } = await import('../../scenes/stylesBaked');
    const { STYLE_GROUPS } = await import('../../scenes/styles');
    const file = (u: string) => path.join(root, 'public', u.split('?')[0]);
    for (const [sceneId, styles] of Object.entries(STYLE_BAKED)) {
      for (const [key, bake] of Object.entries(styles!)) {
        const group = STYLE_GROUPS.find((g) => key.startsWith(`${g.id}--`) && g.sceneId === sceneId);
        expect(group, `${sceneId}/${key}`).toBeDefined();
        expect(fs.existsSync(file(bake.patch)), bake.patch).toBe(true);
        // A style is only shown once every item of its group is baked on the new design
        expect(Object.keys(bake.items).sort(), `${sceneId}/${key} items`).toEqual([...group!.itemIds].sort());
        for (const [itemId, item] of Object.entries(bake.items)) {
          expect(group!.itemIds).toContain(itemId);
          for (const p of item.parts) expect(fs.existsSync(file(p.mask)), p.mask).toBe(true);
        }
      }
    }
  });
});

describe('keepByColour', () => {
  // A 9×1 strip: brown board, board, a 1 px green gap, board ×2, a 3 px pale-garden gap, board
  const px = (rgb: number[][]) => new Uint8ClampedArray(rgb.flatMap((c) => [...c, 255]));
  const BOARD = [160, 100, 60];
  const GREEN = [60, 140, 50];
  const strip = px([BOARD, BOARD, GREEN, BOARD, BOARD, GREEN, GREEN, GREEN, BOARD]);
  const full = () => {
    const m = emptyMask(9, 1);
    m.alpha.fill(255);
    return m;
  };
  const range = { hueMin: 8, hueMax: 40, minSat: 0.2 };

  it('keeps the item’s own colour and drops the rest', () => {
    const out = keepByColour(full(), strip, { ...range, maxHole: 0, minPiece: 1 });
    expect([...out.alpha]).toEqual([255, 255, 0, 255, 255, 0, 0, 0, 255]);
  });

  it('refills holes up to maxHole and drops kept specks below minPiece', () => {
    const out = keepByColour(full(), strip, { ...range, maxHole: 1, minPiece: 2 });
    // the 1 px gap is refilled; the 3 px gap stays open; the lone board at the end is a speck
    expect([...out.alpha]).toEqual([255, 255, 255, 255, 255, 0, 0, 0, 0]);
  });

  it('never adds outside the mask and keeps soft alpha', () => {
    const m = full();
    m.alpha[0] = 0;
    m.alpha[1] = 128;
    const out = keepByColour(m, strip, { ...range, maxHole: 0, minPiece: 1 });
    expect(out.alpha[0]).toBe(0);
    expect(out.alpha[1]).toBe(128);
  });

  it('accepts further colour ranges (`also`)', () => {
    const out = keepByColour(full(), strip, { ...range, maxHole: 0, minPiece: 1, also: [{ hueMin: 100, hueMax: 130 }] });
    expect([...out.alpha].every((a) => a === 255)).toBe(true);
  });
});

describe('look layers', () => {
  const fencing = SCENES.find((s) => s.id === 'fencing')!;
  const kitchen = SCENES.find((s) => s.id === 'kitchen')!;

  it('fences are recoloured, other items textured', () => {
    expect(lookLayers(fencing, { 'left-fence': 'fen-black' }, {}).every((l) => l.surface.recolor)).toBe(true);
    // Paint too: measured against the client's references, the textured render on the baked light
    // matches as well as recolouring (tests/e2e/kitchenColour.spec.ts) and paints over oak cleanly
    expect(lookLayers(kitchen, { island: 'kit-navy-lacquer', worktop: 'kit-crema-marble' }, {}).every((l) => !l.surface.recolor)).toBe(true);
  });

  it('uses the masks of the styles drawn in the picture, not of a style still loading', () => {
    const base = lookLayers(kitchen, { island: 'kit-navy-lacquer' }, {});
    expect(base.map((l) => l.surface.mask)).toEqual(BAKED.kitchen!.items.island.parts.map((p) => p.mask));
    const styled = lookLayers(kitchen, { island: 'kit-navy-lacquer' }, { 'kitchen-doors': 'slab' });
    expect(styled.length).toBeGreaterThan(0);
    expect(styled.every((l) => String(l.surface.mask).includes('/styles/kitchen-doors--slab/'))).toBe(true);
  });

  it("draws the picket in Black and White from the client's pictures, never recoloured", async () => {
    const { drawnFinish, styleBake, styleDrawing } = await import('../../scenes/stylesBaked');
    const both = (m: string) => ({ 'left-fence': m, 'right-fence': m });
    for (const m of ['fen-black', 'fen-white']) {
      expect(drawnFinish('fencing', 'fence', 'original', both(m))).toBe(m);
      // Once that picture is drawn (`original` in the drawn styles) no recolour layer goes over it
      expect(lookLayers(fencing, both(m), { fence: 'original' })).toEqual([]);
    }
    // One run only, or Cedar (the photo itself): no picture, recoloured as before / nothing to do
    expect(drawnFinish('fencing', 'fence', 'original', { 'left-fence': 'fen-white' })).toBeUndefined();
    expect(drawnFinish('fencing', 'fence', 'original', both('fen-cedar'))).toBeUndefined();
    expect(lookLayers(fencing, { 'left-fence': 'fen-white' }, {}).every((l) => l.surface.recolor)).toBe(true);
    // The picket's pictures are no style: it keeps the scene's own masks, and is no design card
    expect(styleBake('fencing', 'fence', 'original')).toBeUndefined();
    expect(styleDrawing('fencing', 'fence', 'original')?.variants).toBeDefined();
  });
});

describe('outlineRegion', () => {
  it('fills every traced outline of the items, gaps and all', () => {
    const q = (x: number, y: number) => ({ xPct: x / 20, yPct: y / 10 });
    const region = outlineRegion(
      [{ outline: [[q(0, 0), q(5, 0), q(5, 10), q(0, 10)]] }, { outline: [{ points: [q(10, 0), q(20, 0), q(20, 10), q(10, 10)], solid: true }] }, {}],
      20,
      10
    );
    expect(region.alpha[5 * 20 + 2]).toBe(255);
    expect(region.alpha[5 * 20 + 15]).toBe(255);
    // Between the two outlines: not part of either item
    expect(region.alpha[5 * 20 + 7]).toBe(0);
  });

  it('covers the fence gaps its baked masks leave out', () => {
    const fencing = SCENES.find((s) => s.id === 'fencing')!;
    const region = outlineRegion(fencing.items.map((i) => i.recipe), 1600, 1600);
    // A gap between two pickets (x 158, y 1150) and the path between the runs (x 830)
    expect(region.alpha[1150 * 1600 + 158]).toBe(255);
    expect(region.alpha[1150 * 1600 + 830]).toBe(0);
  });
});

describe('trimBySaturation', () => {
  it('keeps a knob’s saturated ring and its highlight, drops the pale paint around it', () => {
    const w = 17;
    const h = 17;
    const rgba = new Uint8ClampedArray(w * h * 4);
    const mask = emptyMask(w, h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const d = Math.max(Math.abs(x - 8), Math.abs(y - 8));
        // A knob on the island: a white highlight in a brass ring, on cream in shadow (sat ~0.35),
        // a little warmer (sat 0.4) right beside the knob, where the colour rule took it
        const [r, g, b] = d === 0 ? [250, 250, 245] : d <= 2 ? [180, 120, 40] : d === 3 ? [200, 160, 120] : [200, 165, 130];
        rgba.set([r, g, b, 255], i * 4);
        if (d <= 3) mask.alpha[i] = 255;
      }
    const out = trimBySaturation(mask, rgba, 0.15);
    const at = (x: number, y: number) => out.alpha[y * w + x];
    expect(at(8, 8)).toBe(255); // the highlight, enclosed
    expect(at(6, 8)).toBe(255); // brass
    expect(at(5, 8)).toBe(0); // the paint in its shadow
    expect(at(0, 0)).toBe(0);
  });
});
