import { test, expect } from '@playwright/test';

test('after the first load, the app loads and tracks offline', async ({ page, context }) => {
  await page.goto('./');
  // The service worker activates once everything is precached (~22 MB).
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'AirStrings' })).toBeVisible();
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-status', 'tracking', {
    timeout: 60_000,
  });
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
});
