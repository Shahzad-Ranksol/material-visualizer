import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import shades from '../../scenes/paintShades.json';
import { APPS } from '../../apps/registry';
import { BAKED } from '../../scenes/baked';
import { materialById, materialsFor } from '../../scenes/materials';
import { contactErrors, NO_CONTACT, quoteText } from '../../components/configurator/quote';
import { hitNear } from '../../scenes/recipeMask';
import { lookLayers } from '../../scenes/lookLayers';
import { SCENES } from '../../scenes/scenes';
import { PAINT_TEXTURES, texturedPaint } from '../../scenes/paintTextures';
import { decodeLook, encodeLook, initialStudioState, lookKey, studioReducer } from '../../scenes/studioState';
import { toneChannel } from '../../services/renderer/materialPreprocess';
import { lookLabel, paintClicked, paintedWith, texturedWith, wizardSteps } from '../../components/configurator/wizard';

const FAMILIES = ['Whites', 'Yellows', 'Oranges', 'Reds', 'Pinks', 'Purples', 'Blues', 'Greens', 'Browns', 'Greys'];

describe('the paint shades', () => {
  it('each has a unique code, a name, a colour and a family; every family is filled', () => {
    expect(shades.length).toBeGreaterThan(700);
    expect(new Set(shades.map((s) => s.code)).size).toBe(shades.length);
    for (const s of shades) {
      expect(s.code).toMatch(/^HP\d{4}$/);
      expect(s.name.trim().length, s.code).toBeGreaterThan(1);
      expect(s.rgb.length === 3 && s.rgb.every((v) => Number.isInteger(v) && v >= 0 && v <= 255), s.code).toBe(true);
      expect(FAMILIES).toContain(s.family);
    }
    for (const f of FAMILIES) expect(shades.filter((s) => s.family === f).length, f).toBeGreaterThan(20);
  });

  it("keeps each shade's own colour", () => {
    expect(shades.find((s) => s.code === 'HP0357')).toMatchObject({ name: 'Theatre Brick', rgb: [235, 93, 55] });
    expect(shades.find((s) => s.code === 'HP0093')).toMatchObject({ name: 'Gentle Milk', rgb: [241, 241, 244] });
  });

  it('are the only finishes on walls and ceilings, their swatch the exact colour', () => {
    const offered = materialsFor('paint', ['wall']);
    expect(offered.length).toBe(shades.length);
    expect(materialsFor('paint', ['ceiling']).length).toBe(shades.length);
    expect(offered.every((m) => m.collection === 'paint' && m.code && m.family)).toBe(true);
    expect(materialById('paint-hp0357')!.albedoUrl).toContain('%23eb5d37');
  });
});

describe('the quote request', () => {
  const ok = { name: 'Test Customer', phone: '+1 (555) 010-0199', email: 'customer@example.com' };

  it('needs a name, a phone number and an email', () => {
    expect(contactErrors(ok)).toEqual({});
    expect(Object.keys(contactErrors(NO_CONTACT))).toEqual(['name', 'phone', 'email']);
    for (const phone of ['12345', 'call me', '1234567890123456']) expect(contactErrors({ ...ok, phone })).toHaveProperty('phone');
    for (const email of ['customer', 'customer@example', 'a b@example.com']) expect(contactErrors({ ...ok, email })).toHaveProperty('email');
  });

  it('carries every colour, the link and the details; without a form, no details', () => {
    const rows = [{ title: 'Back wall', value: 'Theatre Brick · HP0357' }, { title: 'Ceiling', value: 'As shown' }];
    const text = quoteText('paint', 'Retro bedroom', rows, 'https://example.com/d', ok);
    for (const t of ['Retro bedroom', '• Back wall: Theatre Brick · HP0357', '• Ceiling: As shown', 'Name: Test Customer', 'Email: customer@example.com', 'https://example.com/d']) expect(text).toContain(t);
    expect(quoteText('kitchen', 'Classic', rows, 'x')).toBe("Hello,\n\nI'd like a quote for this kitchen design (Classic):\n\n• Back wall: Theatre Brick · HP0357\n• Ceiling: As shown\n\nDesign link: x\n");
  });
});

describe('the paint app', () => {
  const app = APPS.paint;

  it('paints every wall and the ceiling on one step: no step per wall', () => {
    const walls = { 'paint-bedroom': ['walls', 'feature-wall', 'media-wall', 'ceiling'], 'paint-living': ['walls', 'feature-wall', 'fireplace-wall', 'fireplace', 'ceiling'], 'paint-kitchen': ['walls', 'feature-wall', 'window-wall', 'ceiling'], 'paint-bathroom': ['walls', 'feature-wall', 'pillar', 'ceiling'] };
    for (const [id, items] of Object.entries(walls)) {
      const scene = SCENES.find((s) => s.id === id)!;
      const steps = wizardSteps(app, scene, (i) => !!BAKED[scene.id]?.items[i], 2);
      expect(steps.map((s) => s.id)).toEqual(['scene', 'paint', 'texture', 'summary']);
      // A texture on any wall, never the ceiling
      expect((steps[2] as { itemIds: string[] }).itemIds).toEqual(items.filter((i) => i !== 'ceiling'));
      expect((steps[1] as { finishItems?: string[] }).finishItems).toEqual(items);
      expect((steps[1] as { materials?: unknown[] }).materials!.length).toBe(shades.length);
    }
  });

  it('a clicked bare wall takes the colour in hand; a painted one keeps its own', () => {
    expect(paintClicked({}, 'walls', null)).toEqual({});
    expect(paintClicked({}, 'walls', 'a')).toEqual({ walls: 'a' });
    expect(paintClicked({ walls: 'a' }, 'ceiling', 'b')).toEqual({ walls: 'a', ceiling: 'b' });
    expect(paintClicked({ walls: 'a' }, 'walls', 'b')).toEqual({ walls: 'a' });
  });

  it('the fireplace is painted with its wall, until it has a colour of its own', () => {
    const together = app.steps[0].finish!.together;
    expect(paintClicked({}, 'fireplace-wall', 'a', together)).toEqual({ 'fireplace-wall': 'a', fireplace: 'a' });
    expect(paintClicked({}, 'fireplace', 'a', together)).toEqual({ fireplace: 'a' });
    expect(paintedWith({ 'fireplace-wall': 'a', fireplace: 'a' }, 'fireplace-wall', together)).toEqual(['fireplace-wall', 'fireplace']);
    // Its own colour, or taken off it: the wall changes alone
    expect(paintedWith({ 'fireplace-wall': 'a', fireplace: 'b' }, 'fireplace-wall', together)).toEqual(['fireplace-wall']);
    expect(paintedWith({ 'fireplace-wall': 'a' }, 'fireplace-wall', together)).toEqual(['fireplace-wall']);
    expect(paintedWith({ walls: 'a' }, 'walls', together)).toEqual(['walls']);
  });

  it('draws the layers in one order, whichever wall was clicked first', () => {
    const scene = SCENES.find((s) => s.id === 'paint-living')!;
    const order = (ids: string[]) => lookLayers(scene, Object.fromEntries(ids.map((i) => [i, 'paint-hp0357'])), {}).map((l) => l.surface.mask);
    expect(order(['ceiling', 'fireplace-wall', 'fireplace'])).toEqual(order(['fireplace', 'fireplace-wall', 'ceiling']));
  });

  it('draws a wall with its soft-edged mask while the ceiling is bare, its whole one under a painted ceiling', () => {
    const scene = SCENES.find((s) => s.id === 'paint-living')!;
    const mask = (look: Record<string, string>) => lookLayers(scene, look, {})[0].surface.mask;
    expect(mask({ 'fireplace-wall': 'paint-hp0357' })).toContain('fireplace-wall.alone.png');
    expect(mask({ 'fireplace-wall': 'paint-hp0357', ceiling: 'paint-hp0093' })).toContain('fireplace-wall.part0.png');
  });

  it('names every colour on the picture, one shared by two walls once', () => {
    const steps = wizardSteps(app, SCENES.find((s) => s.id === 'paint-bedroom')!, () => true, 2);
    expect(lookLabel(steps, {}, { walls: 'paint-hp0357', 'feature-wall': 'paint-hp0357', ceiling: 'paint-hp0093' })).toBe('Theatre Brick · Gentle Milk');
  });

  it('a click just beside a thin wall still finds it, one further off does not', () => {
    const alpha = new Uint8ClampedArray(100 * 10);
    for (let y = 0; y < 10; y++) alpha.fill(255, y * 100, y * 100 + 3);
    const masks = [{ id: 'media-wall', mask: { width: 100, height: 10, alpha }, area: 30 }];
    expect(hitNear(masks, 0.01, 0.5, 0.04, 0.04)).toBe('media-wall');
    expect(hitNear(masks, 0.05, 0.5, 0.04, 0.04)).toBe('media-wall');
    expect(hitNear(masks, 0.2, 0.5, 0.04, 0.04)).toBeNull();
  });
});

describe('the paint textures', () => {
  const brick = materialById('paint-hp0357')!;

  it('are named as Hollin\'s own, each with its map', () => {
    expect(PAINT_TEXTURES.map((t) => t.name)).toEqual(['Hollin Marbella', 'Hollin Nimbus', 'Hollin Linea', 'Hollin Lustre', 'Hollin Velour']);
    for (const t of PAINT_TEXTURES) expect(fs.existsSync(`public${t.map}`), t.map).toBe(true);
  });

  it('keep the shade: a mid-grey map leaves it exactly, dark multiplies, light lifts toward white', () => {
    for (const v of [0, 55, 235, 255]) expect(toneChannel(v, 128)).toBe(v);
    expect(toneChannel(200, 64)).toBe(100);
    expect(toneChannel(55, 255)).toBe(255);
    expect(toneChannel(255, 200)).toBe(255);
  });

  it('go over the paint; smooth, an unknown texture or no paint changes nothing', () => {
    expect(texturedPaint(brick, 'nimbus')).toMatchObject({ id: 'paint-hp0357+nimbus', toneUrl: '/materials/paint_nimbus.jpg', albedoUrl: brick.albedoUrl });
    expect(texturedPaint(brick, undefined)).toBe(brick);
    expect(texturedPaint(brick, 'nope')).toBe(brick);
    const scene = SCENES.find((s) => s.id === 'paint-kitchen')!;
    const layers = lookLayers(scene, { walls: brick.id, 'feature-wall': brick.id }, {}, { walls: 'linea', 'window-wall': 'linea' });
    expect(layers.map((l) => l.material.id).sort()).toEqual(['paint-hp0357', 'paint-hp0357+linea']);
  });

  it('stay through a change of colour, and go with the paint', () => {
    let s = studioReducer(initialStudioState('paint-kitchen'), { type: 'texture', itemIds: ['walls'], textureId: 'linea' });
    expect(s.textures).toBeUndefined();
    s = studioReducer(s, { type: 'assign', itemIds: ['walls'], materialId: brick.id });
    const smooth = lookKey(s);
    s = studioReducer(s, { type: 'texture', itemIds: ['walls'], textureId: 'linea' });
    expect(lookKey(s)).not.toBe(smooth);
    s = studioReducer(s, { type: 'assign', itemIds: ['walls'], materialId: 'paint-hp0093' });
    expect(s.textures).toEqual({ walls: 'linea' });
    expect(studioReducer(s, { type: 'texture', itemIds: ['walls'], textureId: null }).textures).toBeUndefined();
    expect(studioReducer(s, { type: 'remove', itemId: 'walls' }).textures).toBeUndefined();
    expect(studioReducer(s, { type: 'scene', sceneId: 'paint-bathroom' }).textures).toBeUndefined();
  });

  it('are in the share link, only on a wall it paints', () => {
    const read = (q: string) => decodeLook(q, () => true, () => true, () => true, undefined, undefined, (_, item, id) => item !== 'ceiling' && PAINT_TEXTURES.some((t) => t.id === id));
    const state = initialStudioState('paint-kitchen', { walls: brick.id }, {}, undefined, { walls: 'velour' });
    expect(read(encodeLook(state))).toEqual({ sceneId: 'paint-kitchen', assignments: { walls: brick.id }, styles: {}, textures: { walls: 'velour' } });
    expect(read(`scene=paint-kitchen&look=walls:${brick.id},ceiling:${brick.id}&tex=walls:nope,ceiling:linea,feature-wall:linea`)).not.toHaveProperty('textures');
  });

  it('the fireplace takes its wall\'s texture while the two look the same', () => {
    const together = APPS.paint.steps[0].finish!.together;
    const both = { 'fireplace-wall': 'a', fireplace: 'a' };
    expect(texturedWith(both, {}, 'fireplace-wall', together)).toEqual(['fireplace-wall', 'fireplace']);
    expect(texturedWith(both, { fireplace: 'linea' }, 'fireplace-wall', together)).toEqual(['fireplace-wall']);
    expect(texturedWith({ ...both, fireplace: 'b' }, {}, 'fireplace-wall', together)).toEqual(['fireplace-wall']);
  });
});
