import { expect, test, type Page } from '@playwright/test';
import {
  drawString,
  nextFrame,
  openHand,
  pinchingHand,
  pixel,
  push,
  screenshot,
  startScripted,
  state,
} from './helpers';

const left = { x: 340, y: 400 };
const right = { x: 940, y: 400 };

/** Collect uncaught page errors, to check nothing crashed. */
function pageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

test('headless Chromium (software WebGL) draws with Canvas 2D, without bloom', async ({ page }) => {
  await startScripted(page);
  const s = await state(page);
  expect(s.glRenderer).toMatch(/swiftshader/i);
  expect(s.graphics).toEqual({ kind: 'canvas', why: 'software-gl' });
  expect(s.bloom).toEqual({ on: false, reason: 'canvas' });
});

// Headless only has software WebGL, so the WebGL path (what a GPU gets) is forced here.
test('the WebGL renderer with bloom draws fingertips, the provisional and placed strings', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const errors = pageErrors(page);
  await startScripted(page, '&renderer=webgl&bloom=on');
  const s = await state(page);
  expect(s.graphics).toEqual({ kind: 'webgl', why: 'forced' });
  expect(s.bloom).toEqual({ on: true, reason: 'forced' });

  const hand = openHand(0, { x: 600, y: 300 });
  await push(page, [hand]);
  for (const tip of hand.tips.slice(1)) {
    const [r, g, b] = await pixel(page, tip);
    expect(g).toBeGreaterThan(200);
    expect(b).toBeGreaterThan(200);
    expect(r).toBeLessThan(g!);
  }

  await push(page, [pinchingHand(0, left), pinchingHand(1, right)]);
  const [, g, b] = await pixel(page, { x: 640, y: 400 });
  expect(g).toBeGreaterThan(200);
  expect(b).toBeGreaterThan(200);
  // Bloom: light spreads well beyond the line itself (a few px wide).
  const [, gHalo, bHalo] = await pixel(page, { x: 640, y: 412 });
  expect(bHalo).toBeGreaterThan(30);
  expect(gHalo).toBeGreaterThan(30);
  await screenshot(page, 'webgl-provisional-string');

  await push(page, [pinchingHand(0, left), { ...pinchingHand(1, right), pinching: false }]);
  await push(page, []);
  const [r2, g2, b2] = await pixel(page, { x: 640, y: 400 });
  expect(r2).toBeGreaterThan(b2!); // amber, not cyan
  expect(g2).toBeGreaterThan(b2!);
  await screenshot(page, 'webgl-placed-string');
  expect(errors).toEqual([]);
});

for (const renderer of ['webgl', 'canvas']) {
  test(`${renderer}: drawing objects of removed strings are released`, async ({ page }) => {
    test.setTimeout(60_000);
    await startScripted(page, `&renderer=${renderer}`);
    for (let i = 0; i < 9; i++) {
      await drawString(
        page,
        { x: 200 + i * 20, y: 90 + i * 70 },
        { x: 1000 - i * 60, y: 90 + i * 70 },
      );
      await nextFrame(page); // so every string, the first included, gets drawn
    }
    await expect.poll(async () => (await state(page)).drawnStrings).toBe(8);
    const s = await state(page);
    expect(s.strings).toHaveLength(8);
  });
}

test('without WebGL, the page says so and still draws, in the simpler style', async ({ page }) => {
  const errors = pageErrors(page);
  await page.addInitScript(() => {
    const noWebGL = <T extends { getContext: (...a: never[]) => unknown }>(proto: T) => {
      const original = proto.getContext;
      proto.getContext = function (this: T, type: string, ...rest: unknown[]) {
        if (/webgl/i.test(type)) return null;
        return (original as (...a: unknown[]) => unknown).call(this, type, ...rest);
      } as T['getContext'];
    };
    noWebGL(HTMLCanvasElement.prototype);
    noWebGL(OffscreenCanvas.prototype);
  });
  await startScripted(page);
  await expect(page.locator('#banner')).toBeVisible();
  await expect(page.locator('#banner')).toContainText('WebGL isn’t available');
  expect(await state(page)).toMatchObject({
    graphics: { kind: 'canvas', why: 'no-webgl' },
    glRenderer: null,
  });

  await drawString(page, left, right);
  const [r, g, b] = await pixel(page, { x: 640, y: 400 });
  expect(r).toBeGreaterThan(b!); // the amber string is drawn
  expect(g).toBeGreaterThan(b!);
  await screenshot(page, 'no-webgl');
  expect(errors).toEqual([]);
});

test('if no renderer can start, the page says so and keeps running', async ({ page }) => {
  const errors = pageErrors(page);
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
    OffscreenCanvas.prototype.getContext = () => null;
  });
  await startScripted(page);
  await expect(page.locator('#banner')).toContainText('couldn’t start graphics');
  await expect(page.locator('#top-bar')).toBeVisible();
  await drawString(page, left, right);
  const s = await state(page);
  expect(s.graphics).toBe('failed');
  expect(s.strings).toHaveLength(1); // the game logic still runs
  await expect.poll(async () => (await state(page)).renderFrames).toBeGreaterThan(5);
  expect(errors).toEqual([]);
});

// On the default renderer only: Pixi builds the same geometry for both renderers, and
// software WebGL under a parallel test run draws a frame every second or so, by which
// time the pulse (DECAY_TAU 1.1 s) has mostly faded.
test("a pluck widens and brightens the string's glow", async ({ page }) => {
  await startScripted(page);
  await drawString(page, left, right);
  const beside = { x: 640, y: 412 }; // 12 px off the string: just outside its glow at rest
  const [, , , restAlpha] = await pixel(page, beside);
  const index = (y: number) => ({
    id: 0 as const,
    tips: [
      { x: 100, y: 100 },
      { x: 600, y },
    ],
  });
  // Explicit times: a quick swipe, however slowly a loaded machine runs the test.
  const t0 = await page.evaluate(() => performance.now());
  await push(page, [index(350)], t0);
  await push(page, [index(450)], t0 + 30);
  await push(page, []);
  expect((await state(page)).plucks).toBe(1);
  // Polled: a frame that began before the pluck arrived still draws it at rest.
  await expect
    .poll(async () => (await pixel(page, beside))[3], { intervals: [0, 0, 0, 50], timeout: 3000 })
    .toBeGreaterThan(restAlpha! + 15);
});
