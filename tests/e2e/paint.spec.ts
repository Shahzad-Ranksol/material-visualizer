import { test, expect, Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The paint app (VITE_APP=paint, :3020): a room, its walls, a feature wall that follows them until
// it has its own colour, the ceiling, the summary; only the painted surfaces change.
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

for (const [scene, title] of [['paint-bedroom', 'Retro bedroom'], ['paint-living', 'Arched living room']]) {
  test(`${title}: walls, a feature wall, the ceiling, the summary; only they change`, async ({ page }) => {
    test.setTimeout(150_000);
    // Only the bedroom has a media wall, so only it asks for one
    const media = scene === 'paint-bedroom';
    const models: string[] = [];
    page.on('request', (r) => r.url().includes('/models/') && models.push(r.url()));
    await page.goto(PAINT);
    await expect(page).toHaveTitle('Hollin Paints');
    await page.getByTestId(`layout-${scene}`).click();
    await page.getByTestId('start').click();
    await expect(page.getByTestId('step-note')).toHaveText(media ? 'Step 2 of 6' : 'Step 2 of 5');

    // The walls: the feature wall goes with them, the ceiling stays
    await pick(page, 'HP0583');
    await expect(page.getByTestId('look-chip')).toHaveText('Valley Pine');
    const first = await changes(page, scene);
    expect(first.outside).toBe(0);
    expect(first.share.walls).toBeGreaterThan(0.6);
    expect(first.share['feature-wall']).toBeGreaterThan(0.6);
    if (media) expect(first.share['media-wall']).toBeGreaterThan(0.4);
    expect(first.share.ceiling).toBeLessThan(0.02);
    // The link holds only what was chosen
    expect(page.url()).not.toContain('feature-wall');

    await page.getByTestId('next').click();
    await pick(page, 'HP0357');
    await page.getByTestId('next').click();
    if (media) {
      await pick(page, 'HP0541');
      await page.getByTestId('next').click();
    }
    await pick(page, 'gentle milk');
    expect((await changes(page, scene)).outside).toBe(0);

    await page.getByTestId('next').click();
    const summary = page.getByTestId('design-summary');
    for (const t of ['Valley Pine · HP0583', 'Theatre Brick · HP0357', 'Gentle Milk · HP0093', ...(media ? ['Lagoon Indigo · HP0541'] : [])]) await expect(summary).toContainText(t);
    await expect(page.getByTestId('quote')).toHaveAttribute('href', /HP0357/);
    await page.reload();
    await expect(summary).toContainText('Theatre Brick · HP0357');
    expect(models).toEqual([]);
  });
}

test('shades: a tab per family, search by name or code, a chosen feature colour taps off', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(`${PAINT}/design?scene=paint-bedroom&step=1`);
  await expect(page.getByTestId('shade-family')).toHaveCount(10);
  await page.getByRole('button', { name: 'Blues' }).click();
  expect(await page.getByTestId('finish-chip').count()).toBeGreaterThan(50);
  await page.getByTestId('shade-search').fill('zzz');
  await expect(page.getByText('No colour matches')).toBeVisible();
  await pick(page, 'valley pine');
  await page.getByTestId('next').click();
  await pick(page, 'HP0357');
  await expect(page.getByTestId('look-chip')).toHaveText('Valley Pine · Theatre Brick');
  await page.getByTestId('finish-chip').click();
  await expect(page.getByTestId('look-chip')).toHaveText('Valley Pine');
});

test('phone: the media wall is in view on its step, and only there', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // How much of the picture is cut off its left side, px
  const cut = () => page.evaluate(() => {
    const at = (q: string) => document.querySelector(q)!.getBoundingClientRect().left;
    return at('[data-testid=picture-frame]') - at('.picture-box');
  });
  await page.goto(`${PAINT}/design?scene=paint-bedroom&look=walls:paint-hp0563&step=3`);
  await expect(page.getByRole('heading', { name: 'Paint the media wall' })).toBeVisible();
  await expect.poll(cut).toBeLessThan(1);
  const chip = (await page.getByTestId('look-chip').boundingBox())!;
  expect(chip.x).toBeGreaterThan(16);
  await page.getByTestId('next').click();
  await expect(page.getByRole('heading', { name: 'Paint the ceiling' })).toBeVisible();
  await expect.poll(cut).toBeGreaterThan(40);
});
