import { expect, test } from '@playwright/test';
import { state } from './helpers';

test('the real hand model loads from this site and runs on the fake camera', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  const external: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // MediaPipe logs informational lines ("INFO: Created TensorFlow Lite XNNPACK delegate") as errors.
  page.on(
    'console',
    (m) => m.type() === 'error' && !m.text().startsWith('INFO:') && errors.push(m.text()),
  );
  page.on('request', (r) => {
    if (!r.url().startsWith('http://localhost')) external.push(r.url());
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('.live-dot')).toHaveAttribute('data-status', 'live', {
    timeout: 60_000,
  });
  await expect
    .poll(async () => (await state(page)).handFrames, { timeout: 10_000 })
    .toBeGreaterThan(10);

  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});
