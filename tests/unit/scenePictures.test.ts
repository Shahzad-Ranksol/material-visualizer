import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SCENES } from '../../scenes/scenes';
import { fitPictures, isPictured, pictureOffers, scenePicture } from '../../scenes/scenePictures';
import { lookLayers } from '../../scenes/lookLayers';

const garden = SCENES.find((s) => s.id === 'fencing-garden')!;
const root = path.resolve(__dirname, '../..');

describe('scene pictures (the privacy fence)', () => {
  it('every combination is a picture on disk; the photo is its own combination', () => {
    expect(Object.keys(garden.pictures!.files)).toHaveLength(10);
    for (const url of Object.values(garden.pictures!.files)) expect(fs.existsSync(path.join(root, 'public', url.split('?')[0])), url).toBe(true);
    expect(scenePicture(garden, {})).toBe(garden.photo);
    expect(scenePicture(garden, { posts: 'fen-espresso', boards: 'fen-cedar' })).toBe(garden.photo);
    expect(scenePicture(garden, { posts: 'fen-white', boards: 'fen-black' })).toMatch(/pictures\/fen-white\+fen-black\.jpg/);
    // Boards alone keep the photo's posts
    expect(scenePicture(garden, { boards: 'fen-white' })).toMatch(/fen-espresso\+fen-white/);
    // Not pictured: Black posts with White or Espresso boards
    expect(scenePicture(garden, { posts: 'fen-black', boards: 'fen-white' })).toBeUndefined();
  });

  it('offers only what was pictured with the earlier choices, whatever the later ones', () => {
    // Posts come first: every post colour has some picture, whatever the boards
    for (const m of ['fen-espresso', 'fen-black', 'fen-white']) expect(pictureOffers(garden, ['posts'], m, { boards: 'fen-white' }, [])).toBe(true);
    // Boards after Black posts: Cedar and Black only
    const black = { posts: 'fen-black' };
    expect(['fen-cedar', 'fen-black', 'fen-espresso', 'fen-white'].filter((m) => pictureOffers(garden, ['boards'], m, black, ['posts']))).toEqual(['fen-cedar', 'fen-black']);
    expect(['fen-cedar', 'fen-black', 'fen-espresso', 'fen-white'].filter((m) => pictureOffers(garden, ['boards'], m, { posts: 'fen-white' }, ['posts']))).toHaveLength(4);
    // Other scenes' items: always
    const front = SCENES.find((s) => s.id === 'fencing')!;
    expect(pictureOffers(front, ['left-fence'], 'fen-white', {}, [])).toBe(true);
  });

  it('Black posts drop boards they were never pictured with; pictured items are never rendered over', () => {
    expect(fitPictures(garden, { posts: 'fen-black', boards: 'fen-white' }, ['posts'])).toEqual({ posts: 'fen-black' });
    expect(fitPictures(garden, { posts: 'fen-black', boards: 'fen-cedar' }, ['posts'])).toEqual({ posts: 'fen-black', boards: 'fen-cedar' });
    expect(isPictured(garden, 'boards')).toBe(true);
    expect(lookLayers(garden, { posts: 'fen-white', boards: 'fen-black' }, {})).toEqual([]);
  });
});

describe("scene pictures (the back garden's other designs)", () => {
  it('each is pictured in Cedar, Espresso, Black and White, every picture on disk', () => {
    for (const id of ['fencing-slat', 'fencing-mesh', 'fencing-trellis', 'fencing-rustic', 'fencing-patio']) {
      const scene = SCENES.find((s) => s.id === id)!;
      const [item] = scene.pictures!.items;
      expect(Object.keys(scene.pictures!.files).sort(), id).toEqual(['fen-black', 'fen-cedar', 'fen-espresso', 'fen-white']);
      for (const url of Object.values(scene.pictures!.files)) expect(fs.existsSync(path.join(root, 'public', url.split('?')[0])), url).toBe(true);
      expect(scenePicture(scene, {})).toBe(scene.photo);
      expect(scenePicture(scene, { [item]: 'fen-black' })).toBe(scene.pictures!.files['fen-black']);
      expect(isPictured(scene, item)).toBe(true);
      expect(lookLayers(scene, { [item]: 'fen-white' }, {})).toEqual([]);
    }
  });
});
