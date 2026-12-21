// Criterion 21: drawing keeps the display refresh rate even when tracking is
// slower. Runs in its own Playwright project, after the others, so parallel
// tests don't starve the CPU and distort the rates.
import { expect, test, type Page } from '@playwright/test';
import { openHand, push, startScripted, state } from './helpers';

type Rates = {
  seconds: number;
  refreshes: number;
  renders: number;
  handFrames: number;
  maxGapMs: number;
};

/** Over `ms`, count display refreshes with an rAF loop independent of the app, and the app's own counters. */
function measure(page: Page, ms: number): Promise<Rates> {
  return page.evaluate(async (ms) => {
    let refreshes = 0;
    let maxGapMs = 0;
    let last = performance.now();
    let counting = true;
    const count = (now: number) => {
      refreshes++;
      maxGapMs = Math.max(maxGapMs, now - last);
      last = now;
      if (counting) requestAnimationFrame(count);
    };
    const before = window.__airstrings.state();
    last = performance.now();
    requestAnimationFrame(count);
    await new Promise((r) => setTimeout(r, ms));
    counting = false;
    const after = window.__airstrings.state();
    return {
      seconds: ms / 1000,
      refreshes,
      renders: after.renderFrames - before.renderFrames,
      handFrames: after.handFrames - before.handFrames,
      maxGapMs: Math.round(maxGapMs),
    };
  }, ms);
}

const perSecond = (r: Rates) => ({
  refreshes: +(r.refreshes / r.seconds).toFixed(1),
  renders: +(r.renders / r.seconds).toFixed(1),
  handFrames: +(r.handFrames / r.seconds).toFixed(1),
  maxGapMs: r.maxGapMs,
});

test('with the real model tracking, drawing keeps the refresh rate while hand frames come slower', async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('.live-dot')).toHaveAttribute('data-status', 'live', {
    timeout: 60_000,
  });
  await expect
    .poll(async () => (await state(page)).handFrames, { timeout: 15_000 })
    .toBeGreaterThan(3);

  const r = await measure(page, 3000);
  const rates = { ...perSecond(r), delegate: (await state(page)).trackingDelegate };
  console.log('real model, per second:', JSON.stringify(rates));
  await testInfo.attach('rates.json', {
    body: JSON.stringify(rates),
    contentType: 'application/json',
  });

  expect(r.handFrames).toBeGreaterThan(0); // tracking is running…
  expect(r.renders).toBeGreaterThanOrEqual(r.refreshes - 2); // …drawing every refresh…
  expect(r.refreshes).toBeGreaterThan(r.handFrames); // …which outpace the hand frames
  expect(rates.refreshes).toBeGreaterThan(30); // and the page isn't stalled by inference
  expect(r.maxGapMs).toBeLessThan(150);
});

test('with no hand frames arriving at all, drawing keeps the refresh rate', async ({ page }) => {
  await startScripted(page);
  await push(page, [openHand(0, { x: 600, y: 300 })]);
  const r = await measure(page, 1000);
  expect(r.handFrames).toBe(0);
  expect(r.refreshes).toBeGreaterThan(30);
  expect(r.renders).toBeGreaterThanOrEqual(r.refreshes - 2);
});
