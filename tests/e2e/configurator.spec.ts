import { test, expect, Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The customer configurators on their baked scenes: no models, no network beyond the dev server.
// Kitchen (the default server, :3000) walks the steps, applies designs and finishes, and checks
// every pixel outside the finished items' masks is byte-identical to the photo; then compare,
// download and the share link. Fencing runs as its own app (VITE_APP=fencing, :3010): a design,
// its colour (none for the herringbone), a length with its price, the summary.

const baked = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../scenes/baked.json'), 'utf8'));
const stylesBaked = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../scenes/styles.baked.json'), 'utf8'));
const kitchen = baked.kitchen;
const FENCING = 'http://localhost:3010';

// Pixels of the look that differ from the photo where no finished item's mask covers them
// Pixels of the look that differ from the photo outside the masks (and outside `band`'s rows: a
// design drawn from the client's own picture of it, which brings the garden behind it too)
const changedOutsideMasks = async (page: Page, maskUrls: string[], photoUrl = '/scenes/kitchen/photo.png', band?: { y: number; h: number }) => {
  await page.getByTestId('look-image').waitFor();
  return page.evaluate(async ({ urls, photoUrl, band }) => {
    const load = async (src: string) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0);
      return ctx.getImageData(0, 0, c.width, c.height);
    };
    const look = await load((document.querySelector('[data-testid=look-image]') as HTMLImageElement).src);
    const photo = await load(photoUrl);
    const masks = await Promise.all(urls.map(load));
    let changed = 0;
    for (let i = 0; i < look.data.length; i += 4) {
      if (masks.some((m) => m.data[i] > 0)) continue;
      const y = Math.floor(i / 4 / look.width);
      if (band && y >= band.y && y < band.y + band.h) continue;
      if (look.data[i] !== photo.data[i] || look.data[i + 1] !== photo.data[i + 1] || look.data[i + 2] !== photo.data[i + 2]) changed++;
    }
    return { changed, size: [look.width, look.height, photo.width, photo.height] };
  }, { urls: maskUrls, photoUrl, band });
};

const lookPixel = (page: Page, x: number, y: number) =>
  page.evaluate(async ({ x, y }) => {
    const img = new Image();
    img.src = (document.querySelector('[data-testid=look-image]') as HTMLImageElement).src;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    return [...ctx.getImageData(x, y, 1, 1).data.slice(0, 3)];
  }, { x, y });

const settled = (page: Page) => expect(page.getByText('Preparing your finish…')).toBeHidden({ timeout: 60_000 });

test.describe('kitchen', () => {
  test.skip(!kitchen?.items?.island || !kitchen?.items?.worktop, 'kitchen not baked — run npm run scenes:bake');

  test('intro → steps → finishes, only inside the masks; compare, download, share', async ({ page }) => {
    test.setTimeout(150_000);
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Design your dream kitchen' })).toBeVisible();
    await expect(page).toHaveTitle('Native Coast Kitchen Appliances');
    // The wordmark and the menu (labels for now, the Layout Designer the current page)
    await expect(page.getByTestId('brand')).toContainText('Native Coast');
    await expect(page.getByRole('navigation', { name: 'Main' })).toContainText('Layout Designer');
    await expect(page.getByRole('navigation', { name: 'Main' }).getByText('Layout Designer')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('link', { name: 'Layout Designer' })).toHaveAttribute('href', 'https://ntc-visualiser.vercel.app/');
    // The layout is chosen on the front page (Classic to start with): picking one swaps the photo
    await expect(page.getByRole('heading', { name: 'Choose your layout' })).toBeVisible();
    await expect(page.getByTestId('layout-kitchen')).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('layout-kitchen-galley').click();
    await expect(page.getByTestId('layout-kitchen-galley')).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('layout-kitchen').click();
    // Start opens the step after the layout: the door style
    await page.getByTestId('start').click();
    await expect(page.getByTestId('step-note')).toHaveText('Step 2 of 5');

    // Step 3: the colour goes on every front at once
    await page.getByTestId('next').click();
    await expect(page.getByRole('heading', { name: 'Choose a colour' })).toBeVisible();
    await page.locator('[data-testid=finish-chip][data-material=kit-navy-lacquer]').click();
    await expect(page.getByTestId('look-image')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('look-chip')).toContainText('Midnight Navy');

    // Step 4: only worktop materials are offered
    await page.getByTestId('next').click();
    const offered = await page.locator('[data-testid=finish-chip]').evaluateAll((els) => els.map((e) => e.getAttribute('data-material')));
    expect(offered.sort()).toEqual(['kit-bianco-quartz', 'kit-concrete', 'kit-crema-marble']);
    await page.locator('[data-testid=finish-chip][data-material=kit-bianco-quartz]').click();
    await settled(page);

    const fronts = ['wall-cabinets', 'tall-units', 'canopy', 'base-cabinets', 'island', 'worktop'];
    const maskUrls = fronts.flatMap((id) => kitchen.items[id].parts.map((p: { mask: string }) => p.mask));
    const { changed, size } = await changedOutsideMasks(page, maskUrls);
    expect(size[0]).toBe(size[2]);
    expect(size[1]).toBe(size[3]);
    expect(changed).toBe(0);

    // The URL carries the look and the step
    expect(decodeURIComponent(page.url())).toContain('island:kit-navy-lacquer');
    expect(page.url()).toContain('step=3');

    // Before / after shows the original on one side
    await page.getByTestId('compare-toggle').click();
    await expect(page.getByText('Original')).toBeVisible();
    expect(await page.getByTestId('look-image').evaluate((el) => (el as HTMLElement).style.clipPath)).toContain('inset');
    await page.getByTestId('compare-toggle').click();

    // Walk to the summary; Download hands over a PNG
    while (await page.getByTestId('next').count()) await page.getByTestId('next').click();
    await expect(page.getByTestId('design-summary')).toContainText('Midnight Navy');
    await expect(page.getByTestId('design-summary')).toContainText('Bianco Quartz');
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download').click()]);
    expect(download.suggestedFilename()).toBe('kitchen-design.png');
    // No splashback or floor step, and no Copy link (the quote request carries the design's link)
    await expect(page.getByTestId('design-summary')).not.toContainText('Splashback');
    await expect(page.getByTestId('design-summary')).not.toContainText('Floor');
    await expect(page.getByText('Copy link')).toHaveCount(0);
    await expect(page.getByTestId('quote')).toHaveAttribute('href', /Design%20link/);

    // A reload restores the look and the step
    await page.reload();
    await expect(page.getByTestId('design-summary')).toContainText('Bianco Quartz');

    // Back goes back a step; a tap on the picture stays on the step (no jumping to another)
    await page.getByTestId('back').click();
    await expect(page.getByTestId('step-note')).toHaveText('Step 4 of 5');
    await page.waitForTimeout(500); // item masks load for hit-testing
    const box = (await page.getByTestId('scene-canvas').boundingBox())!;
    // The island, whose first step is the door style
    await page.getByTestId('scene-canvas').click({ position: { x: box.width * 0.55, y: box.height * 0.85 } });
    await page.waitForTimeout(300);
    await expect(page.getByTestId('step-note')).toHaveText('Step 4 of 5');

    expect(requests.filter((u) => u.includes('/models/'))).toEqual([]);
  });

  test('a door style, then a colour on it; a chosen finish taps off', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/design?scene=kitchen&step=1');
    await page.locator('[data-testid=style-card][data-style=slab]').click();
    await expect(page.locator('[data-testid=style-card][data-style=slab]')).toHaveAttribute('aria-pressed', 'true');
    // Styles made on the photo before the vases were removed are not offered until regenerated
    await expect(page.locator('[data-testid=style-card][data-style=thick-stone]')).toHaveCount(0);
    await page.getByTestId('next').click();
    await page.locator('[data-testid=finish-chip][data-material=kit-burgundy]').click();
    await expect.poll(() => decodeURIComponent(page.url())).toContain('styles=kitchen-doors:slab');
    expect(decodeURIComponent(page.url())).toContain('island:kit-burgundy');
    await page.locator('[data-testid=finish-chip][data-material=kit-burgundy]').click();
    await expect.poll(() => decodeURIComponent(page.url())).not.toContain('island:kit-burgundy');
  });

  for (const [sceneId, label] of [['kitchen-modern', 'Modern U-shape'], ['kitchen-galley', 'Galley with island']] as const) {
    test(`layout ${label}: a colour changes only the fronts`, async ({ page }) => {
      test.setTimeout(150_000);
      await page.goto('/design');
      await page.getByRole('button', { name: label }).click();
      await expect(page.getByTestId('look-chip')).toContainText(label);
      await page.getByTestId('next').click();
      await expect(page.getByRole('heading', { name: 'Choose a colour' })).toBeVisible();
      await page.locator('[data-testid=finish-chip][data-material=kit-charcoal]').click();
      await expect(page.getByTestId('look-image')).toBeVisible({ timeout: 90_000 });
      await settled(page);
      const items = Object.entries(baked[sceneId].items as Record<string, { parts: { mask: string }[] }>);
      const fronts = ['wall-cabinets', 'tall-units', 'canopy', 'base-cabinets', 'island'];
      const maskUrls = items.filter(([id]) => fronts.includes(id)).flatMap(([, it]) => it.parts.map((p) => p.mask));
      const { changed, size } = await changedOutsideMasks(page, maskUrls, `/scenes/${sceneId}/photo.png`);
      expect(size[0]).toBe(size[2]);
      expect(changed).toBe(0);
    });
  }

  test('old studio links open the configurator on the same look', async ({ page }) => {
    await page.goto('/studio?scene=kitchen&look=island:kit-sage-lacquer');
    await expect(page).toHaveURL(/\/design\?/);
    expect(decodeURIComponent(page.url())).toContain('island:kit-sage-lacquer');
  });

  test('a finish cross-fades in over the picture; with reduced motion it simply appears', async ({ page, browser }) => {
    test.setTimeout(120_000);
    // The incoming look (not yet promoted: no alt, no test id) and how it fades
    const fadeOf = (p: typeof page) =>
      p.waitForFunction(
        () => {
          const img = document.querySelector<HTMLImageElement>('[data-testid=scene-canvas] img[alt=""]');
          if (!img) return null;
          const cs = getComputedStyle(img);
          return { property: cs.transitionProperty, duration: cs.transitionDuration, easing: cs.transitionTimingFunction };
        },
        null,
        { timeout: 60_000, polling: 'raf' },
      ).then((h) => h.jsonValue());

    await page.goto('/design?scene=kitchen&step=2');
    await page.waitForTimeout(500);
    const fading = fadeOf(page);
    await page.locator('[data-testid=finish-chip][data-material=kit-sage-lacquer]').click();
    expect(await fading).toEqual({ property: 'opacity', duration: '0.6s', easing: 'ease-in-out' });
    await expect(page.getByTestId('look-image')).toBeVisible({ timeout: 10_000 });
    // No roller canvas or sheen over the picture any more
    await expect(page.locator('[data-testid=scene-canvas] canvas[aria-hidden]')).toHaveCount(0);

    const reduced = await browser.newContext({ reducedMotion: 'reduce', baseURL: test.info().project.use.baseURL });
    const still = await reduced.newPage();
    await still.goto('/design?scene=kitchen&step=2');
    await still.waitForTimeout(500);
    const instant = fadeOf(still);
    await still.locator('[data-testid=finish-chip][data-material=kit-sage-lacquer]').click();
    expect((await instant)?.property).not.toBe('opacity');
    await expect(still.getByTestId('look-image')).toBeVisible({ timeout: 60_000 });
    await reduced.close();
  });

  test('the kitchen app never offers another scene', async ({ page }) => {
    await page.goto('/design?scene=fencing&styles=fence:closeboard');
    await expect(page.getByTestId('look-chip')).toContainText('Classic with island');
    expect(page.url()).toContain('scene=kitchen');
  });
});

test.describe('fencing', () => {
  test.skip(!baked.fencing?.items?.['left-fence'] || !baked.fencing?.items?.['right-fence'], 'fencing not baked — run npm run scenes:bake');
  const fenceMasks = ['left-fence', 'right-fence'].flatMap((id) => baked.fencing.items[id].parts.map((p: { mask: string }) => p.mask));
  const picketBand = stylesBaked.fencing['fence--original'].rect;

  test('design, colour, length with its price, summary; only the fence changes; share it', async ({ page }) => {
    test.setTimeout(180_000);
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    await page.goto(`${FENCING}/`);
    await expect(page).toHaveTitle('Hollin Fencing');
    // The front garden is the first of the two fences; Start opens the step after the choice
    await expect(page.getByTestId('layout-fencing')).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('start').click();
    await expect(page.getByTestId('step-note')).toHaveText(/^Step 2 of [45]$/);
    // The photo's own design is priced from its cheapest rate per metre
    await expect(page.getByTestId('price-chip')).toContainText('Picket');
    await expect(page.getByTestId('price-chip')).toContainText('$92.00 per metre');

    // The designs, once drawn: the herringbone has no colour step
    const designs = page.locator('[data-testid=style-card]');
    if (await designs.count()) {
      const before = await page.getByTestId('step-note').textContent();
      await page.locator('[data-testid=style-card][data-style=herringbone]').click();
      await expect(page.getByTestId('step-note')).not.toHaveText(before!);
      await expect(page.getByTestId('price-chip')).toContainText('$215.00 per metre');
      await page.getByTestId('next').click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('How much fence?');
      await page.getByTestId('back').click();
      await page.locator('[data-testid=style-card][data-style=original]').click();
      await page.getByTestId('next').click();
    }

    // Colour: White, the client's own picture of the picket in white (not a recolour), swept in
    // from the left; nothing outside the fence's band changes
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Choose a colour');
    await page.locator('[data-testid=finish-chip][data-material=fen-white]').click();
    await expect(page.locator('img[data-transition=wipe]')).toHaveCount(1, { timeout: 60_000 });
    await settled(page);
    await expect(page.getByTestId('look-chip')).toHaveText('White');
    const { changed, size } = await changedOutsideMasks(page, fenceMasks, '/scenes/fencing/photo.jpg', picketBand);
    expect(size).toEqual([1600, 1600, 1600, 1600]);
    expect(changed).toBe(0);
    // A picket's foot is white, as in the client's picture (the recolour left it grey with dark gaps)
    expect(Math.min(...(await lookPixel(page, 324, 1270)))).toBeGreaterThan(200);

    // Length: each with its price for the design
    await page.getByTestId('next').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('How much fence?');
    await expect(page.locator('[data-testid=length-card][data-length="100m"]')).toContainText('$10,500');
    await expect(page.locator('[data-testid=length-card][data-length="1000m"]')).toContainText('$92,000');
    await page.locator('[data-testid=length-card][data-length="100m"]').click();
    await expect(page.locator('[data-testid=length-card][data-length="100m"]')).toHaveAttribute('aria-pressed', 'true');

    // Summary: the colour, the length and its price, in the quote too; the link restores it all
    await page.getByTestId('next').click();
    await expect(page.getByTestId('design-summary')).toContainText('White');
    await expect(page.getByTestId('design-summary')).toContainText('100 m · $10,500');
    expect(decodeURIComponent((await page.getByTestId('quote').getAttribute('href'))!)).toContain('Length: 100 m · $10,500');
    expect(decodeURIComponent(page.url())).toContain('len=100m');
    await page.reload();
    await expect(page.getByTestId('design-summary')).toContainText('100 m · $10,500');
    await expect(page.getByTestId('design-summary')).toContainText('White');
    // No model and no image AI from the customer app
    expect(requests.filter((u) => u.includes('/models/') || u.includes('generativelanguage.googleapis.com') || u.includes('api.openai.com'))).toEqual([]);
  });

  test("the privacy fence: its five designs, then posts and boards, each look the client's own picture; priced", async ({ page }) => {
    test.setTimeout(180_000);
    await page.goto(`${FENCING}/`);
    // The fence's style on the front page: the front garden's, a privacy, a patio or a farm fence
    await expect(page.locator('[data-testid^=layout-]')).toHaveCount(4);
    await page.getByTestId('layout-fencing-garden').click();
    await page.getByTestId('start').click();
    // Its designs, next: each another fence in the back garden, priced as its own
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pick your fence');
    await expect(page.locator('[data-testid=scene-choice]')).toHaveCount(5);
    await page.locator('[data-testid=scene-choice][data-scene=fencing-mesh]').click();
    await expect(page.getByTestId('price-chip')).toContainText('Mesh panel fence');
    await page.locator('[data-testid=scene-choice][data-scene=fencing-garden]').click();
    await expect(page.getByTestId('price-chip')).toContainText('Privacy fence');
    await page.getByTestId('next').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Choose your posts');
    await expect(page.getByTestId('price-chip')).toContainText('Privacy fence');
    await expect(page.getByTestId('price-chip')).toContainText('$158.00 per metre');
    // No cedar posts
    await expect(page.locator('[data-testid=finish-chip]')).toHaveCount(3);

    // White posts, then White boards: the client's picture of exactly that, shown whole
    await page.locator('[data-testid=finish-chip][data-material=fen-white]').click();
    await page.getByTestId('next').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Choose your boards');
    await expect(page.locator('[data-testid=finish-chip]')).toHaveCount(4);
    await page.locator('[data-testid=finish-chip][data-material=fen-white]').click();
    await settled(page);
    await expect(page.getByTestId('look-chip')).toHaveText('White posts · White boards');
    await expect(page.getByTestId('look-image')).toHaveAttribute('src', /pictures\/fen-white\+fen-white\.jpg/, { timeout: 60_000 });

    // Back to Black posts: the client has no picture of them with White boards, which go
    await page.getByTestId('back').click();
    await page.locator('[data-testid=finish-chip][data-material=fen-black]').click();
    await expect(page.getByTestId('look-chip')).toHaveText('Black posts');
    await page.getByTestId('next').click();
    await expect(page.locator('[data-testid=finish-chip]')).toHaveCount(2);
    await page.locator('[data-testid=finish-chip][data-material=fen-black]').click();
    await settled(page);
    await expect(page.getByTestId('look-image')).toHaveAttribute('src', /pictures\/fen-black\+fen-black\.jpg/, { timeout: 60_000 });
    const { changed } = await changedOutsideMasks(page, [], '/scenes/fencing-garden/pictures/fen-black+fen-black.jpg');
    expect(changed).toBe(0);

    // Its price, and the summary and quote
    await page.getByTestId('next').click();
    await expect(page.locator('[data-testid=length-card][data-length="100m"]')).toContainText('$18,000');
    await page.locator('[data-testid=length-card][data-length="100m"]').click();
    await page.getByTestId('next').click();
    await expect(page.getByTestId('design-summary')).toContainText('Black');
    await expect(page.getByTestId('design-summary')).toContainText('100 m · $18,000');
    expect(decodeURIComponent((await page.getByTestId('quote').getAttribute('href'))!)).toContain('(Privacy fence)');
    await page.reload();
    await expect(page.getByTestId('look-image')).toHaveAttribute('src', /fen-black\+fen-black/, { timeout: 60_000 });
  });

  test('the farm fence: its seven designs, then the colour, each look a picture', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(`${FENCING}/`);
    await page.getByTestId('layout-fencing-farm-board').click();
    await page.getByTestId('start').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pick your fence');
    await expect(page.locator('[data-testid=scene-choice]')).toHaveCount(7);
    await page.locator('[data-testid=scene-choice][data-scene=fencing-farm-cross]').click();
    await expect(page.getByTestId('price-chip')).toContainText('Crossbuck fence');
    await page.getByTestId('next').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Choose a colour');
    await expect(page.locator('[data-testid=finish-chip]')).toHaveCount(4);
    await page.locator('[data-testid=finish-chip]').first().click();
    await expect(page.getByTestId('look-image')).toHaveAttribute('src', /fencing-farm-cross\/pictures\//, { timeout: 60_000 });
  });
});
