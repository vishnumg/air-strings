import { expect, test } from '@playwright/test';
import { screenshot, state } from './helpers';

// The GitHub Pages build (BASE_PATH=/air-strings/) served under /air-strings/, as on
// https://vishnumg.github.io/air-strings/. Every asset (scripts, CSS, worker, WASM,
// model) must load from under the subpath: anything outside it 404s here, as on Pages.
test('the Pages build runs the real model under /air-strings/', async ({ page, baseURL }) => {
  test.setTimeout(90_000);
  const root = baseURL!;
  expect(new URL(root).pathname).toBe('/air-strings/');
  const errors: string[] = [];
  const outside: string[] = [];
  const failed: string[] = [];
  const requests: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // MediaPipe logs informational lines ("INFO: Created TensorFlow Lite XNNPACK delegate") as errors.
  page.on(
    'console',
    (m) => m.type() === 'error' && !m.text().startsWith('INFO:') && errors.push(m.text()),
  );
  page.on('request', (r) => {
    requests.push(r.url());
    if (!r.url().startsWith(root)) outside.push(r.url());
  });
  page.on('requestfailed', (r) => failed.push(`${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => r.status() >= 400 && failed.push(`${r.url()} ${r.status()}`));

  await page.goto(root);
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('.live-dot')).toHaveAttribute('data-status', 'live', {
    timeout: 60_000,
  });
  await expect
    .poll(async () => (await state(page)).handFrames, { timeout: 10_000 })
    .toBeGreaterThan(10);
  await screenshot(page, 'pages-subpath-live');

  console.log(`pages build, requests:\n  ${requests.join('\n  ')}`);
  for (const asset of [
    'models/hand_landmarker.task',
    'mediapipe/wasm/vision_wasm_module_internal',
  ]) {
    expect(requests.some((u) => u.startsWith(root + asset))).toBe(true);
  }
  expect(requests.some((u) => /\/assets\/.*\.css$/.test(u))).toBe(true);
  expect(requests.some((u) => /\/assets\/landmarker\.worker.*\.js$/.test(u))).toBe(true);
  expect(errors).toEqual([]);
  expect(failed).toEqual([]);
  expect(outside).toEqual([]);
});
