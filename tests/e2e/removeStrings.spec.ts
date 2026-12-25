import { expect, test, type Page } from '@playwright/test';
import {
  drawString,
  nextFrame,
  openHand,
  pinchingHand,
  push,
  screenshot,
  startScripted,
  state,
} from './helpers';

// Undo, Clear and Ctrl/Cmd+Z in the top bar. Viewport 1280×720.
const left = { x: 340, y: 400 };
const right = { x: 940, y: 400 };

test.describe('on Windows and Linux', () => {
  test.beforeEach(async ({ page }) => startScripted(page));

  const at = (y: number) =>
    [
      { x: 340, y },
      { x: 940, y },
    ] as const;
  const ids = async (page: Page) => (await state(page)).strings.map((s) => s.id);

  test('Undo and Clear are disabled until a string is placed, and again once all are gone', async ({
    page,
  }) => {
    const undo = page.getByRole('button', { name: 'Undo' });
    const clear = page.getByRole('button', { name: 'Clear strings' });
    await expect(undo).toBeDisabled();
    await expect(clear).toBeDisabled();
    await drawString(page, ...at(300));
    await expect(undo).toBeEnabled();
    await expect(clear).toBeEnabled();
    await screenshot(page, '12-undo-clear-enabled');
    await undo.click();
    await expect(undo).toBeDisabled();
    await expect(clear).toBeDisabled();
  });

  test('Undo removes the string placed last, then the one before', async ({ page }) => {
    for (const y of [200, 350, 500]) await drawString(page, ...at(y));
    const [first, second] = await ids(page);
    const undo = page.getByTestId('undo');
    await undo.click();
    expect(await ids(page)).toEqual([first, second]);
    await undo.click();
    expect(await ids(page)).toEqual([first]);
    await nextFrame(page);
    expect((await state(page)).drawnStrings).toBe(1);
  });

  test('Clear removes every string', async ({ page }) => {
    for (const y of [200, 350, 500]) await drawString(page, ...at(y));
    await page.getByTestId('clear').click();
    expect((await state(page)).strings).toEqual([]);
    await nextFrame(page);
    expect((await state(page)).drawnStrings).toBe(0);
    await expect(page.getByTestId('undo')).toBeDisabled();
    await screenshot(page, '13-cleared');
  });

  test('Ctrl+Z undoes the last string', async ({ page }) => {
    await page.keyboard.press('Control+z');
    for (const y of [200, 350]) await drawString(page, ...at(y));
    const [first] = await ids(page);
    await page.keyboard.press('Control+z');
    expect(await ids(page)).toEqual([first]);
    await page.keyboard.press('Control+Shift+z');
    expect(await ids(page)).toEqual([first]);
    await page.keyboard.press('Control+z');
    expect(await ids(page)).toEqual([]);
    await expect(page.getByTestId('undo')).toBeDisabled();
  });

  test('a removed string cannot be plucked', async ({ page }) => {
    await drawString(page, ...at(400));
    await page.getByTestId('undo').click();
    await push(page, [openHand(0, { x: 600, y: 350 })]);
    await push(page, [openHand(0, { x: 600, y: 450 })]);
    expect((await state(page)).plucks).toBe(0);
  });

  test('a note already sounding rings out after its string is removed', async ({ page }) => {
    await drawString(page, ...at(400));
    await push(page, [openHand(0, { x: 600, y: 350 })]);
    await push(page, [openHand(0, { x: 600, y: 450 })]);
    await page.getByTestId('clear').click();
    await expect.poll(async () => (await state(page)).audioPeak).toBeGreaterThan(0.01);
  });

  test('removing strings does not interrupt a string being drawn', async ({ page }) => {
    for (const y of [200, 350]) await drawString(page, ...at(y));
    const [a, b] = at(550);
    await push(page, [pinchingHand(0, a), pinchingHand(1, b)]);
    await page.getByTestId('undo').click();
    await page.keyboard.press('Control+z');
    expect((await state(page)).gesture).toBe('drawing');
    await push(page, [pinchingHand(0, a), { ...pinchingHand(1, b), pinching: false }]);
    const s = await state(page);
    expect(s.strings).toHaveLength(1);
    expect(s.strings[0]).toMatchObject({ a, b });
  });
});

test.describe('on a Mac', () => {
  test('Cmd+Z undoes the last string and Ctrl+Z does not', async ({ page }) => {
    await page.addInitScript(() =>
      Object.defineProperty(Navigator.prototype, 'platform', { get: () => 'MacIntel' }),
    );
    await startScripted(page);
    await drawString(page, left, right);
    await page.keyboard.press('Control+z');
    expect((await state(page)).strings).toHaveLength(1);
    await page.keyboard.press('Meta+z');
    expect((await state(page)).strings).toHaveLength(0);
  });
});
