import { expect, test } from '@playwright/test';
import { screenshot, state } from './helpers';

test('if tracking fails mid-session, the live dot leaves "live" and a banner says so', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));

  await page.goto('/');
  await page.getByRole('button', { name: 'Start' }).click();
  const dot = page.locator('.live-dot');
  await expect(dot).toHaveAttribute('data-status', 'live', { timeout: 60_000 });
  await expect
    .poll(async () => (await state(page)).handFrames, { timeout: 15_000 })
    .toBeGreaterThan(3);

  await page.evaluate(() => window.__airstrings.failTracking());

  await expect(dot).toHaveAttribute('data-status', 'error', { timeout: 5_000 });
  await expect(page.locator('#banner')).toBeVisible();
  await expect(page.locator('#banner')).toContainText('Hand tracking stopped');

  // Tracking has stopped, but drawing carries on and nothing threw.
  const before = await state(page);
  await page.waitForTimeout(1000);
  const after = await state(page);
  expect(after.handFrames).toBe(before.handFrames);
  expect(after.renderFrames - before.renderFrames).toBeGreaterThan(10);
  expect(pageErrors).toEqual([]);
  await screenshot(page, '12-tracking-stopped');
});
