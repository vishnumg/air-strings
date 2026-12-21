import { expect, test } from '@playwright/test';
import {
  drawString,
  openHand,
  pinchingHand,
  pixel,
  push,
  screenshot,
  startScripted,
  state,
} from './helpers';

// Viewport 1280×720: diagonal ≈ 1468.6px. 600px ≈ 0.41 of it → C4.
const left = { x: 340, y: 400 };
const right = { x: 940, y: 400 };

test.beforeEach(async ({ page }) => startScripted(page));

test('draws glowing cyan dots on each fingertip (criterion 6)', async ({ page }) => {
  const hand = openHand(0, { x: 600, y: 300 });
  await push(page, [hand]);
  await page.waitForTimeout(100);
  for (const tip of hand.tips) {
    const [r, g, b] = await pixel(page, tip);
    expect(g).toBeGreaterThan(200);
    expect(b).toBeGreaterThan(200);
    expect(r).toBeLessThan(g!);
  }
  await screenshot(page, '06-fingertips');
});

test('both hands pinching draw a provisional string, released → placed (criteria 8–9)', async ({
  page,
}) => {
  await push(page, [pinchingHand(0, left), pinchingHand(1, right)]);
  let s = await state(page);
  expect(s.gesture).toBe('drawing');
  expect(s.provisionalNote).toBe('C4');
  expect(s.strings).toHaveLength(0);
  await page.waitForTimeout(100);
  const [, g, b] = await pixel(page, { x: 640, y: 400 });
  expect(g).toBeGreaterThan(200);
  expect(b).toBeGreaterThan(200);
  await screenshot(page, '07-provisional-string');

  await push(page, [pinchingHand(0, left), { ...pinchingHand(1, right), pinching: false }]);
  s = await state(page);
  expect(s.gesture).toBe('idle');
  expect(s.strings).toEqual([{ id: 1, colour: '#ffb02e', note: 'C4', a: left, b: right }]);
  await push(page, []);
  await page.waitForTimeout(100);
  const [r2, g2, b2] = await pixel(page, { x: 640, y: 400 });
  expect(r2).toBeGreaterThan(b2!); // amber, not cyan
  expect(g2).toBeGreaterThan(b2!);
  await screenshot(page, '08-placed-string');
});

test('a short string is discarded on release (criterion 10)', async ({ page }) => {
  // 8% of 1468.6 ≈ 117px.
  await drawString(page, { x: 600, y: 400 }, { x: 700, y: 400 });
  expect((await state(page)).strings).toHaveLength(0);
});

test('a 9th string removes the oldest; colours cycle (criterion 11)', async ({ page }) => {
  for (let i = 0; i < 9; i++) {
    await drawString(
      page,
      { x: 200 + i * 20, y: 90 + i * 70 },
      { x: 1000 - i * 60, y: 90 + i * 70 },
    );
  }
  const s = await state(page);
  expect(s.strings.map((x) => x.id)).toEqual([2, 3, 4, 5, 6, 7, 8, 9]);
  expect(s.strings.map((x) => x.colour)).toEqual([
    '#b57bff',
    '#4dff88',
    '#ff5fa2',
    '#4d9dff',
    '#ffb02e',
    '#b57bff',
    '#4dff88',
    '#ff5fa2',
  ]);
  // The last string is 160px, under 20% of the diagonal → the top note.
  expect(s.strings.at(-1)!.note).toBe('C5');
  await screenshot(page, '09-eight-strings');
});

test('swiping a fingertip across a string plucks it and sound comes out (criteria 16, 18)', async ({
  page,
}) => {
  await drawString(page, left, right);
  await push(page, [openHand(0, { x: 600, y: 350 })]);
  await push(page, [openHand(0, { x: 600, y: 450 })]);
  const s = await state(page);
  expect(s.plucks).toBe(4); // index, middle, ring and little all crossed
  await expect.poll(async () => (await state(page)).audioPeak).toBeGreaterThan(0.01);
  await screenshot(page, '10-plucked');
});

test('the same fingertip cannot re-pluck within 80 ms (criterion 17)', async ({ page }) => {
  await drawString(page, left, right);
  const t0 = await page.evaluate(() => performance.now());
  const index = (y: number) => ({
    id: 0 as const,
    tips: [
      { x: 100, y: 100 },
      { x: 600, y },
    ],
  });
  await push(page, [index(350)], t0);
  await push(page, [index(450)], t0 + 20);
  await push(page, [index(350)], t0 + 50);
  expect((await state(page)).plucks).toBe(1);
  await push(page, [index(450)], t0 + 120);
  expect((await state(page)).plucks).toBe(2);
});

test('mute silences output and toggles the icon (criterion 20)', async ({ page }) => {
  await drawString(page, left, right);
  const mute = page.getByRole('button', { name: 'Mute' });
  await mute.click();
  const unmute = page.getByRole('button', { name: 'Unmute' });
  await expect(unmute).toHaveAttribute('aria-pressed', 'true');
  expect((await state(page)).muted).toBe(true);
  await screenshot(page, '11-muted');

  await push(page, [openHand(0, { x: 600, y: 350 })]);
  await push(page, [openHand(0, { x: 600, y: 450 })]);
  expect((await state(page)).plucks).toBe(4);
  for (let i = 0; i < 5; i++) {
    expect((await state(page)).audioPeak).toBe(0);
    await page.waitForTimeout(50);
  }

  await unmute.click();
  await expect(page.getByRole('button', { name: 'Mute' })).toHaveAttribute('aria-pressed', 'false');
  await push(page, [openHand(0, { x: 600, y: 350 })]);
  await expect.poll(async () => (await state(page)).audioPeak).toBeGreaterThan(0.01);
});

test('drawing keeps the display refresh rate while no tracking frames arrive (criterion 21)', async ({
  page,
}) => {
  await push(page, [openHand(0, { x: 600, y: 300 })]);
  const result = await page.evaluate(async () => {
    // Count display refreshes independently of the app, over the same second.
    let refreshes = 0;
    let counting = true;
    const count = () => {
      refreshes++;
      if (counting) requestAnimationFrame(count);
    };
    const before = window.__airstrings.state();
    requestAnimationFrame(count);
    await new Promise((r) => setTimeout(r, 1000));
    counting = false;
    const after = window.__airstrings.state();
    return {
      refreshes,
      renders: after.renderFrames - before.renderFrames,
      handFrames: after.handFrames - before.handFrames,
    };
  });
  expect(result.handFrames).toBe(0);
  expect(result.refreshes).toBeGreaterThan(0);
  expect(result.renders).toBeGreaterThanOrEqual(result.refreshes - 2);
});
