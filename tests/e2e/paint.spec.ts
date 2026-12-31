import { test, expect, Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The paint app (VITE_APP=paint, :3020): a room, then every wall and the ceiling clicked on
// the picture and painted on one step, the summary; only what was clicked changes.
const PAINT = 'http://localhost:3020';
const baked = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../scenes/baked.json'), 'utf8'));

const settled = async (page: Page) => {
  await expect(page.getByTestId('look-image')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('Preparing your finish…')).toBeHidden({ timeout: 60_000 });
  // The new look has finished fading in over the old one
  await expect(page.locator('[data-testid=scene-canvas] img[alt=""]')).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByTestId('look-image')).toBeVisible();
};
const pick = async (page: Page, code: string) => {
  await page.getByTestId('shade-search').fill(code);
  await expect(page.getByTestId('finish-chip')).toHaveCount(1);
  const before = await page.getByTestId('look-image').getAttribute('src', { timeout: 1000 }).catch(() => null);
  await page.getByTestId('finish-chip').click();
  await expect.poll(() => page.getByTestId('look-image').getAttribute('src', { timeout: 1000 }).catch(() => before), { timeout: 60_000 }).not.toBe(before);
  await settled(page);
};

/** Clicks the picture at a point given in photo pixels. */
const clickAt = async (page: Page, scene: string, [x, y]: number[]) => {
  const box = (await page.getByTestId('scene-canvas').boundingBox())!;
  await page.mouse.click(box.x + (x / baked[scene].width) * box.width, box.y + (y / baked[scene].height) * box.height);
};
/** …on a bare wall with a colour in hand: it is painted by the click alone. */
const clickPaints = async (page: Page, scene: string, at: number[]) => {
  const src = () => page.getByTestId('look-image').getAttribute('src', { timeout: 1000 }).catch(() => null);
  const before = await src();
  await clickAt(page, scene, at);
  await expect.poll(async () => (await src()) ?? before, { timeout: 60_000 }).not.toBe(before);
  await settled(page);
};

/** Pixels that changed where no item paints, and the share changed inside each item. */
const changes = (page: Page, scene: string) =>
  page.evaluate(async ({ items, photoUrl }) => {
    const load = async (src: string) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0);
      return ctx.getImageData(0, 0, c.width, c.height).data;
    };
    const look = await load((document.querySelector('[data-testid=look-image]') as HTMLImageElement).src);
    const photo = await load(photoUrl);
    const masks = await Promise.all(items.map((i) => load(i.mask)));
    const inside = items.map(() => [0, 0]);
    let outside = 0;
    for (let i = 0; i < look.length; i += 4) {
      const differs = look[i] !== photo[i] || look[i + 1] !== photo[i + 1] || look[i + 2] !== photo[i + 2];
      let any = false;
      masks.forEach((m, k) => {
        if (m[i] > 0) any = true;
        if (m[i] > 250) {
          inside[k][0]++;
          if (differs) inside[k][1]++;
        }
      });
      if (!any && differs) outside++;
    }
    return { outside, share: Object.fromEntries(items.map((it, k) => [it.id, inside[k][1] / inside[k][0]])) };
  }, { items: Object.entries(baked[scene].items as Record<string, { parts: { mask: string }[] }>).map(([id, it]) => ({ id, mask: it.parts[0].mask })), photoUrl: `/scenes/${scene}/photo.jpg` });

const ROOMS = [
  { scene: 'paint-bedroom', title: 'Retro bedroom', walls: { walls: [400, 300], 'feature-wall': [1000, 300], 'media-wall': [58, 320], ceiling: [400, 60] }, names: ['Back wall', 'Wall behind the bed', 'Media wall', 'Ceiling'], bed: [700, 700] },
  { scene: 'paint-living', title: 'Arched living room', walls: { walls: [440, 600], 'feature-wall': [900, 480], 'fireplace-wall': [1950, 600], fireplace: [2000, 1000], ceiling: [700, 100] }, names: ['Window wall', 'Far wall', 'Fireplace wall', 'Fireplace', 'Ceiling'], bed: [1000, 1300] },
  { scene: 'paint-kitchen', title: 'Terracotta kitchen', walls: { walls: [900, 300], 'feature-wall': [1700, 600], 'window-wall': [350, 500], ceiling: [900, 60] }, names: ['Back wall', 'Door wall', 'Window wall', 'Ceiling'], bed: [1420, 800] },
  { scene: 'paint-bathroom', title: 'Garden bathroom', walls: { walls: [900, 600], 'feature-wall': [1950, 500], pillar: [1450, 500], ceiling: [900, 100] }, names: ['Back wall', 'Basin wall', 'Column', 'Ceiling'], bed: [300, 1350] },
];
const CODES = ['HP0583', 'HP0357', 'HP0541', 'HP0093', 'HP0563'];

for (const { scene, title, walls, names, bed } of ROOMS) {
  test(`${title}: click a wall, pick its colour; only that wall changes`, async ({ page }) => {
    test.setTimeout(150_000);
    const models: string[] = [];
    page.on('request', (r) => r.url().includes('/models/') && models.push(r.url()));
    await page.goto(PAINT);
    await expect(page).toHaveTitle('Hollin Paints');
    await page.getByTestId(`layout-${scene}`).click();
    await page.getByTestId('start').click();
    await expect(page.getByTestId('step-note')).toHaveText('Step 2 of 4');
    await expect(page.getByTestId('look-chip')).toHaveText(`${title} · as shown`);

    const done: string[] = [];
    for (const [k, [id, at]] of Object.entries(walls).entries()) {
      // The first click has no colour in hand yet; every later one paints at once, then takes its own colour
      // The fireplace was painted with its wall: clicking it only selects it
      if (id === 'fireplace') await clickAt(page, scene, at);
      else if (k) await clickPaints(page, scene, at);
      else await expect(async () => {
        await clickAt(page, scene, at);
        await expect(page.getByTestId(`surface-${id}`)).toHaveAttribute('aria-pressed', 'true', { timeout: 500 });
      }).toPass({ timeout: 20_000 });
      await expect(page.getByTestId(`surface-${id}`)).toHaveAttribute('aria-pressed', 'true');
      await pick(page, CODES[k]);
      done.push(id, ...(id === 'fireplace-wall' ? ['fireplace'] : []));
      const { outside, share } = await changes(page, scene);
      expect(outside).toBe(0);
      for (const [item, s] of Object.entries(share)) {
        if (done.includes(item)) expect(s, `${item} painted`).toBeGreaterThan(0.4);
        else expect(s, `${item} still bare`).toBeLessThan(0.02);
      }
    }
    // The furniture is not paintable: the wall being painted stays the same
    await clickAt(page, scene, bed);
    await expect(page.getByTestId('surface-ceiling')).toHaveAttribute('aria-pressed', 'true');

    // The texture step can be passed over: every wall stays smooth
    await page.getByTestId('next').click();
    await expect(page.getByTestId('texture-smooth')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('next').click();
    const summary = page.getByTestId('design-summary');
    for (const [k, name] of names.entries()) await expect(summary.getByRole('button', { name: new RegExp(`^${name}: .*${CODES[k]}`) })).toBeVisible();
    // The quote: nothing goes without the customer's details, then all of it is in the email
    await page.getByTestId('quote').click();
    await expect(page.getByText('Please enter your name.')).toBeVisible();
    await expect(page.getByLabel('Your name')).toBeFocused();
    await expect(page.getByLabel('Your name')).toBeInViewport();
    await expect(page.getByTestId('quote-ready')).toHaveCount(0);
    await page.getByLabel('Your name').fill('Test Customer');
    await page.getByLabel('Phone number').fill('+1 555 010 0199');
    await page.getByLabel('Email').fill('customer@example');
    await page.getByTestId('quote').click();
    await expect(page.getByText('Please enter an email address')).toBeVisible();
    await page.getByLabel('Email').fill('customer@example.com');
    // Changing a colour on the way keeps what was typed
    await page.getByTestId('back').click();
    await page.getByTestId('next').click();
    await expect(page.getByLabel('Phone number')).toHaveValue('+1 555 010 0199');
    await page.getByTestId('quote').click();
    await expect(page.getByTestId('quote-email')).toBeInViewport();
    const mail = decodeURIComponent((await page.getByTestId('quote-email').getAttribute('href'))!);
    for (const t of ['Name: Test Customer', 'Phone: +1 555 010 0199', 'Email: customer@example.com', title, ...names, ...CODES.slice(0, names.length)]) expect(mail).toContain(t);
    expect(page.url()).not.toContain('customer');
    await page.reload();
    await expect(summary).toContainText('Theatre Brick · HP0357');
    expect(models).toEqual([]);
  });
}

test('a colour picked first is painted by the click; a painted wall keeps its own; off again; all walls at once', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(`${PAINT}/design?scene=paint-bedroom&step=1`);
  await expect(page.getByTestId('shade-family')).toHaveCount(10);
  await page.getByRole('button', { name: 'Blues' }).click();
  expect(await page.getByTestId('finish-chip').count()).toBeGreaterThan(50);
  await page.getByTestId('shade-search').fill('zzz');
  await expect(page.getByText('No colour matches')).toBeVisible();
  await page.getByTestId('shade-search').fill('valley pine');
  await page.getByTestId('finish-chip').click();
  await expect(page.getByTestId('paint-hint')).toHaveText('Now click a wall to paint it Valley Pine.');
  await expect(page.getByTestId('look-image')).toHaveCount(0);
  await clickPaints(page, 'paint-bedroom', [1000, 300]);
  await expect(page.getByTestId('look-chip')).toHaveText('Valley Pine');
  await pick(page, 'HP0357');
  await clickPaints(page, 'paint-bedroom', [400, 300]);
  await pick(page, 'HP0541');
  // Back on the first wall: it keeps its colour, and its swatch is the chosen one
  await clickAt(page, 'paint-bedroom', [1000, 300]);
  await page.getByTestId('shade-search').fill('HP0357');
  await expect(page.getByTestId('finish-chip')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('look-chip')).toHaveText('Lagoon Indigo · Theatre Brick');
  await page.getByTestId('finish-chip').click();
  await expect(page.getByTestId('look-chip')).toHaveText('Lagoon Indigo');
  await page.getByTestId('finish-chip').click();
  await page.getByTestId('paint-all').click();
  await expect(page.getByTestId('look-chip')).toHaveText('Theatre Brick');
  await expect.poll(() => decodeURIComponent(page.url())).toContain('media-wall:paint-hp0357');
  expect(decodeURIComponent(page.url())).not.toContain('ceiling:');
});

test('phone: the whole picture shows, so every wall can be tapped, the thin media wall too', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${PAINT}/design?scene=paint-bedroom&look=walls:paint-hp0563&step=1`);
  const frame = (await page.getByTestId('picture-frame').boundingBox())!;
  const box = (await page.getByTestId('scene-canvas').boundingBox())!;
  expect(Math.abs(frame.width - box.width)).toBeLessThan(2);
  expect(Math.abs(frame.height - box.height)).toBeLessThan(2);
  for (const [id, at] of Object.entries(ROOMS[0].walls))
    await expect(async () => {
      await clickAt(page, 'paint-bedroom', at);
      await expect(page.getByTestId(`surface-${id}`)).toHaveAttribute('aria-pressed', 'true', { timeout: 500 });
    }).toPass({ timeout: 20_000 });
});

test('textures: only painted walls, in their own colour, on the picture, in the summary, the quote and the link', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(`${PAINT}/design?scene=paint-kitchen&step=2`);
  await expect(page.getByTestId('texture-empty')).toBeVisible();
  await page.getByRole('button', { name: 'Paint a wall first' }).click();
  await expect(page.getByTestId('step-note')).toHaveText('Step 2 of 4');
  await page.goto(`${PAINT}/design?scene=paint-kitchen&look=walls:paint-hp0357,feature-wall:paint-hp0541,ceiling:paint-hp0093&step=2`);
  await settled(page);
  await expect(page.getByTestId('texture-wall-walls')).toBeVisible();
  await expect(page.getByTestId('texture-wall-window-wall')).toHaveCount(0);
  await expect(page.getByTestId('texture-wall-ceiling')).toHaveCount(0);
  const src = () => page.getByTestId('look-image').getAttribute('src');
  const patch = () => page.evaluate(async () => {
    const img = new Image();
    img.src = (document.querySelector('[data-testid=look-image]') as HTMLImageElement).src;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = c.height = 200;
    const ctx = c.getContext('2d')!;
    const mean = (x: number, y: number) => {
      ctx.drawImage(img, x, y, 200, 200, 0, 0, 200, 200);
      const d = ctx.getImageData(0, 0, 200, 200).data;
      const sum = [0, 0, 0];
      let rough = 0;
      for (let i = 0; i < d.length; i += 4) {
        for (let k = 0; k < 3; k++) sum[k] += d[i + k];
        if (i >= 32) rough += Math.abs(d[i] + d[i + 1] + d[i + 2] - d[i - 32] - d[i - 31] - d[i - 30]);
      }
      return { mean: sum.map((v) => v / 40000), rough: rough / 40000 };
    };
    return { back: mean(850, 230), door: mean(1590, 450) };
  });
  const smooth = await patch();
  for (const id of ['marbella', 'nimbus', 'linea', 'lustre', 'velour']) {
    const before = await src();
    await page.getByTestId(`texture-${id}`).click();
    await expect.poll(src, { timeout: 60_000 }).not.toBe(before);
    await settled(page);
    const now = await patch();
    // The pattern shows, on this wall only, and the shade stays the shade
    expect(now.back.rough, id).toBeGreaterThan(smooth.back.rough * 1.1);
    expect(now.door).toEqual(smooth.door);
    now.back.mean.forEach((v, k) => expect(Math.abs(v - smooth.back.mean[k]), `${id} keeps its colour`).toBeLessThan(12));
  }
  // A click on the other painted wall picks it; its own texture
  await clickAt(page, 'paint-kitchen', [1700, 600]);
  await expect(page.getByTestId('texture-wall-feature-wall')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('texture-smooth')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('texture-linea').click();
  await page.getByTestId('next').click();
  const summary = page.getByTestId('design-summary');
  await expect(summary).toContainText('Theatre Brick · HP0357 · Hollin Velour');
  await expect(summary).toContainText('HP0541 · Hollin Linea');
  await page.reload();
  await expect(summary).toContainText('HP0541 · Hollin Linea');
  await page.getByTestId('back').click();
  await page.getByTestId('texture-all').click();
  await page.getByTestId('texture-wall-feature-wall').click();
  await expect(page.getByTestId('texture-velour')).toHaveAttribute('aria-pressed', 'true');
});
