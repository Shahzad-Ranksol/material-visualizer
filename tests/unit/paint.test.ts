import { describe, expect, it } from 'vitest';
import shades from '../../scenes/paintShades.json';
import { APPS } from '../../apps/registry';
import { BAKED } from '../../scenes/baked';
import { materialById, materialsFor } from '../../scenes/materials';
import { SCENES } from '../../scenes/scenes';
import { lookLabel, withFollowers, wizardSteps } from '../../components/configurator/wizard';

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

describe('the paint app', () => {
  const app = APPS.paint;

  it('asks walls, feature wall and ceiling, and the media wall in the room that has one', () => {
    for (const id of app.sceneIds) {
      const scene = SCENES.find((s) => s.id === id)!;
      expect(wizardSteps(app, scene, (i) => !!BAKED[scene.id]?.items[i], 2).map((s) => s.id)).toEqual(
        id === 'paint-bedroom' ? ['scene', 'walls', 'feature', 'media', 'ceiling', 'summary'] : ['scene', 'walls', 'feature', 'ceiling', 'summary']
      );
    }
  });

  it("the feature and media walls are the walls' colour until they have their own", () => {
    expect(withFollowers(app, {})).toEqual({});
    expect(withFollowers(app, { ceiling: 'a' })).toEqual({ ceiling: 'a' });
    expect(withFollowers(app, { walls: 'a' })).toEqual({ walls: 'a', 'feature-wall': 'a', 'media-wall': 'a' });
    expect(withFollowers(app, { walls: 'a', 'feature-wall': 'b' })).toEqual({ walls: 'a', 'feature-wall': 'b', 'media-wall': 'a' });
    expect(withFollowers(app, { walls: 'a', 'media-wall': 'c' })).toEqual({ walls: 'a', 'feature-wall': 'a', 'media-wall': 'c' });
    expect(withFollowers(app, { 'feature-wall': 'b' })).toEqual({ 'feature-wall': 'b' });
    // Named once while it follows
    const steps = wizardSteps(app, SCENES.find((s) => s.id === 'paint-bedroom')!, () => true, 2);
    expect(lookLabel(steps, {}, withFollowers(app, { walls: 'paint-hp0357' }))).toBe('Theatre Brick');
  });

  it('other apps have no followers', () => {
    expect(withFollowers(APPS.kitchen, { island: 'kit-sage-lacquer' })).toEqual({ island: 'kit-sage-lacquer' });
  });
});
