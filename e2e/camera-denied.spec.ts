import { test, expect } from '@playwright/test';

test('camera denied shows an explanation and Retry', async ({ page }, testInfo) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Start' }).click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Camera access was blocked');
  await expect(alert.getByRole('button', { name: 'Retry' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('camera-denied.png') });
});
