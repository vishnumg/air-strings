// Criterion 21: drawing keeps the display refresh rate even when tracking is
// slower. Runs in its own Playwright project, after the others, so parallel
// tests don't starve the CPU and distort the rates.
import { expect, test, type Page } from '@playwright/test';
import { drawString, openHand, push, startScripted, state } from './helpers';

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

// The reported machine: 1515×1065 CSS px at devicePixelRatio 2 (≈3030×2130 device px).
// Glow drawn with Canvas 2D shadowBlur cost a near full-screen blur per string per frame
// there, so each placed string cut the frame rate (6 renders/s with a few strings).
test.describe('at 2× device pixels', () => {
  test.use({ viewport: { width: 1515, height: 1065 }, deviceScaleFactor: 2 });

  /**
   * Median ms per app frame, including rasterising the canvas: every rAF callback is
   * timed, and a 1-pixel readback (Canvas 2D or WebGL, whichever the app chose) forces
   * the frame's drawing to finish inside it.
   */
  function drawCost(page: Page, frames: number): Promise<number> {
    return page.evaluate(async (frames) => {
      const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
      const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
      const ctx = gl ? null : canvas.getContext('2d')!;
      const px = new Uint8Array(4);
      const readback = () =>
        gl
          ? gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
          : ctx!.getImageData(0, 0, 1, 1);
      const raf = window.requestAnimationFrame;
      const times: number[] = [];
      await new Promise<void>((done) => {
        window.requestAnimationFrame = (cb) =>
          raf((t) => {
            const t0 = performance.now();
            cb(t);
            readback();
            times.push(performance.now() - t0);
            if (times.length >= frames) done();
          });
      });
      window.requestAnimationFrame = raf;
      times.sort((a, b) => a - b);
      return times[Math.floor(times.length / 2)]!;
    }, frames);
  }

  test('eight long placed strings cost about the same per frame as none, and keep the refresh rate', async ({
    page,
  }, testInfo) => {
    test.setTimeout(90_000);
    // No URL overrides: the renderer and bloom are whatever the app picks here, the
    // path that ships for this machine. Headless Chromium has only SwiftShader, so that
    // is Pixi's Canvas 2D renderer without bloom (render/quality.ts, chooseGraphics).
    await startScripted(page);
    const empty = await drawCost(page, 20);

    // Eight long diagonals, each spanning most of the screen.
    for (let i = 0; i < 8; i++)
      await drawString(page, { x: 60 + i * 45, y: 60 }, { x: 1455 - i * 45, y: 1005 });
    expect((await state(page)).strings).toHaveLength(8);
    const eight = await drawCost(page, 20);
    const r = await measure(page, 2000);

    const { graphics, glRenderer, bloom } = await state(page);
    const result = {
      emptyMs: +empty.toFixed(1),
      eightMs: +eight.toFixed(1),
      ...perSecond(r),
      graphics,
      bloom,
      glRenderer,
    };
    console.log('8 strings at 2×:', JSON.stringify(result));
    await testInfo.attach('eight-strings.json', {
      body: JSON.stringify(result),
      contentType: 'application/json',
    });

    // Headless rasterises in software, so absolute costs are high: eight strings take
    // ~11–15 ms (~27 ms on 2 cores) with layered-stroke glow, ~450 ms with shadowBlur (~55 ms
    // per string). The margin leaves room for slow CI machines and still fails if even
    // one string uses shadowBlur. (Pixi's WebGL renderer on SwiftShader would take
    // ~190 ms here, ~280 ms with bloom: that's why software GL falls back to Canvas 2D.)
    expect(eight).toBeLessThan(2 * empty + 50);
    // Software raster on a 1–2 core runner manages ~30/s here; shadowBlur gave ~2.5/s.
    expect(perSecond(r).refreshes).toBeGreaterThan(20);
    expect(r.renders).toBeGreaterThanOrEqual(r.refreshes - 2);
  });
});
