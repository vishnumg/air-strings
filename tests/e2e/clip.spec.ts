// Replays the owner's own webcam clip through the real hand model, as Chrome's fake
// camera. Local only: run it with `npm run e2e:clip -- <video>` (scripts/clip-e2e.mjs),
// which converts the clip to MJPEG in a temp dir and sets the env vars below. Without
// them (CI, plain `npm run e2e`) the test is skipped. Never commit a clip: the repo is public.
import fs from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { state } from './helpers';

const file = process.env.AIRSTRINGS_CLIP_FILE;
const clipSeconds = Number(process.env.AIRSTRINGS_CLIP_SECONDS);
const delegate = process.env.AIRSTRINGS_CLIP_DELEGATE; // 'cpu' | 'gpu' | undefined
const OUT = 'test-results/clip';

declare global {
  interface Window {
    __clipMeter?: { stop: () => { refreshes: number; maxGapMs: number } };
  }
}

/** Starts an rAF counter independent of the app, so we can tell if the app's renders keep up. */
function startMeter(page: Page): Promise<void> {
  return page.evaluate(() => {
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
    requestAnimationFrame(count);
    window.__clipMeter = {
      stop: () => {
        counting = false;
        return { refreshes, maxGapMs: Math.round(maxGapMs) };
      },
    };
  });
}

/** The renderer behind WebGL on the page (MediaPipe's GPU delegate uses WebGL too). */
const gpuRenderer = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return 'no WebGL2';
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  });

test('a recorded webcam clip places a string and plucks it, at the display rate', async ({
  page,
}) => {
  test.skip(!file, 'Set by `npm run e2e:clip -- <video>`; needs a local webcam clip');
  expect(clipSeconds, 'AIRSTRINGS_CLIP_SECONDS').toBeGreaterThan(0);
  test.setTimeout((3 * clipSeconds + 120) * 1000);
  await fs.mkdir(OUT, { recursive: true });

  await page.goto(delegate ? `/?delegate=${delegate}` : '/');
  // Chrome opens the fake camera at getUserMedia, i.e. on Start, and plays the file from
  // its first frame, looping. Track where in the clip we are from this moment.
  const cameraOpened = Date.now();
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('.live-dot')).toHaveAttribute('data-status', 'live', {
    timeout: 60_000,
  });

  // The model loads part-way through the first pass, so watch the next whole pass.
  const clipMs = clipSeconds * 1000;
  const passStart = cameraOpened + Math.ceil((Date.now() - cameraOpened) / clipMs) * clipMs;
  await page.waitForTimeout(passStart - Date.now());

  const before = await state(page);
  await startMeter(page);
  for (const fraction of [0.25, 0.5, 0.75]) {
    await page.waitForTimeout(passStart + fraction * clipMs - Date.now());
    await page.screenshot({ path: `${OUT}/mid-${fraction * 100}pct.png` });
  }
  await page.waitForTimeout(passStart + clipMs - Date.now());
  const meter = await page.evaluate(() => window.__clipMeter!.stop());
  const after = await state(page);
  const seconds = (Date.now() - passStart) / 1000;
  await page.screenshot({ path: `${OUT}/end.png` });

  const renders = after.renderFrames - before.renderFrames;
  const handFrames = after.handFrames - before.handFrames;
  const plucks = after.plucks - before.plucks;
  const summary = {
    delegate: after.trackingDelegate,
    requestedDelegate: delegate ?? 'auto',
    gpuRenderer: await gpuRenderer(page),
    clipSeconds,
    seconds: +seconds.toFixed(2),
    refreshesPerSec: +(meter.refreshes / seconds).toFixed(1),
    rendersPerSec: +(renders / seconds).toFixed(1),
    handFramesPerSec: +(handFrames / seconds).toFixed(1),
    maxFrameGapMs: meter.maxGapMs,
    stringsPlaced: Math.max(0, after.strings.length - before.strings.length),
    strings: after.strings.map((s) => s.note),
    plucks,
    notes: plucks > 0 ? after.recentNotes.slice(-plucks) : [], // the app keeps the last 64
    screenshots: OUT,
  };
  // Printed before any assertion, so a failing run still reports what it saw.
  console.log(`clip summary: ${JSON.stringify(summary, null, 2)}`);
  await fs.writeFile(`${OUT}/summary.json`, JSON.stringify(summary, null, 2) + '\n');

  expect.soft(handFrames, 'the model saw camera frames').toBeGreaterThan(0);
  expect.soft(after.strings.length, 'strings on screen at the end').toBeGreaterThanOrEqual(1);
  expect.soft(plucks, 'plucks during the pass').toBeGreaterThanOrEqual(1);
  expect
    .soft(renders, 'app renders keep up with the display')
    .toBeGreaterThanOrEqual(meter.refreshes - 2);
  expect.soft(summary.refreshesPerSec, 'display refreshes per second').toBeGreaterThan(50);
});
