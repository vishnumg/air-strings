import { test, expect, type Page } from '@playwright/test';

/** Fail the test on any request that leaves our origin. */
function trackForeignRequests(page: Page, baseURL: string) {
  const origin = new URL(baseURL).origin;
  const foreign: string[] = [];
  page.on('request', (r) => {
    const url = r.url();
    if (!url.startsWith('data:') && !url.startsWith('blob:') && new URL(url).origin !== origin)
      foreign.push(url);
  });
  return foreign;
}

test('start screen explains how to play', async ({ page }, testInfo) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'AirStrings' })).toBeVisible();
  await expect(page.getByText('Left hand')).toBeVisible();
  await expect(page.getByText('Right hand')).toBeVisible();
  const legend = page.getByRole('table', { name: 'Left-hand chords' });
  for (const [chord, pose] of [
    ['C', 'Index finger'],
    ['G', 'Index + middle'],
    ['Am', 'Index + middle + ring'],
    ['F', 'All four fingers'],
  ]) {
    await expect(legend.getByRole('row', { name: `${chord} ${pose}` })).toBeVisible();
  }
  await expect(page.getByRole('button', { name: 'Start' })).toBeEnabled();
  await page.screenshot({ path: testInfo.outputPath('start.png') });
});

test('Start shows the mirrored camera full screen and starts tracking', async ({
  page,
  baseURL,
  browserName,
}, testInfo) => {
  const foreign = trackForeignRequests(page, baseURL!);
  await page.goto('./');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('#start-screen')).toBeHidden({ timeout: 60_000 });
  // Headless Firefox has no WebGL, which MediaPipe's hand graph needs, so there
  // we only check that Start runs the camera.
  if (browserName !== 'firefox') {
    await expect(page.locator('body')).toHaveAttribute('data-status', 'tracking');
    await expect(page.locator('body')).toHaveAttribute('data-audio', 'running');
    await expect(page.locator('#strum-zone')).toBeVisible();
    // The fake camera shows no hands, so no chord is held.
    await expect(page.locator('#chord')).toHaveText('—');
  }

  const video = page.locator('#camera');
  const box = (await video.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box).toEqual({ x: 0, y: 0, width: viewport.width, height: viewport.height });
  const { playing, transform, fit } = await video.evaluate((v: HTMLVideoElement) => ({
    playing: !v.paused && v.videoWidth > 0,
    transform: getComputedStyle(v).transform,
    fit: getComputedStyle(v).objectFit,
  }));
  expect(playing).toBe(true);
  expect(fit).toBe('cover');
  expect(transform).toBe('matrix(-1, 0, 0, 1, 0, 0)'); // mirrored horizontally

  await page.screenshot({ path: testInfo.outputPath('tracking.png') });
  expect(foreign).toEqual([]);
  // The page's Content-Security-Policy refuses any other origin, which also
  // stops MediaPipe's built-in usage logging (sent once a minute).
  const blocked = await page.evaluate(() =>
    fetch('https://example.com/').then(
      () => false,
      () => true,
    ),
  );
  expect(blocked).toBe(true);
});

test('model load failure shows a load error', async ({ page, browserName }) => {
  test.skip(browserName === 'firefox', 'Firefox run covers load and Start only');
  await page.route('**/models/hand_landmarker.task', (r) => r.abort());
  await page.goto('./');
  await page.getByRole('button', { name: 'Start' }).click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Hand tracking could not be loaded', { timeout: 30_000 });
  await expect(page.locator('body')).toHaveAttribute('data-status', 'error');
});
