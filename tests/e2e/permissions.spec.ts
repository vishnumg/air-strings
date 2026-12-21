import { expect, test } from '@playwright/test';
import { screenshot, startScripted, state } from './helpers';

test('shows a start screen and asks for nothing until Start is clicked (criterion 1)', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const calls = { camera: 0, audio: 0 };
    Object.assign(window, { __calls: calls });
    const getUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = (c) => (calls.camera++, getUserMedia(c));
    const Original = window.AudioContext;
    window.AudioContext = class extends Original {
      constructor(options?: AudioContextOptions) {
        super(options);
        calls.audio++;
      }
    };
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'AirStrings' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start' })).toBeVisible();
  await page.waitForTimeout(500);
  const calls = () => page.evaluate(() => (window as unknown as { __calls: object }).__calls);
  expect(await calls()).toEqual({ camera: 0, audio: 0 });
  await screenshot(page, '01-start-screen');

  await page.getByRole('button', { name: 'Start' }).click();
  await expect.poll(calls).toEqual({ camera: 1, audio: 1 });
});

test('with the camera granted, shows the mirrored webcam under the top bar (criterion 2)', async ({
  page,
}) => {
  await startScripted(page);
  await expect(page.locator('#start-screen')).toBeHidden();
  const bar = page.locator('#top-bar');
  await expect(bar).toBeVisible();
  await expect(bar).toContainText('AirStrings');
  await expect(bar.getByTestId('live')).toContainText('live');
  await expect(page.getByRole('button', { name: 'Mute' })).toBeVisible();
  await expect(bar.locator('.live-dot')).toHaveAttribute('data-status', 'live');

  const video = await page.locator('#camera').evaluate((v: HTMLVideoElement) => ({
    playing: !v.paused && v.videoWidth > 0,
    transform: getComputedStyle(v).transform,
    fit: getComputedStyle(v).objectFit,
    box: v.getBoundingClientRect().toJSON(),
  }));
  expect(video.playing).toBe(true);
  expect(video.transform).toBe('matrix(-1, 0, 0, 1, 0, 0)'); // mirrored
  expect(video.fit).toBe('cover');
  expect(video.box).toMatchObject({ x: 0, y: 0, width: 1280, height: 720 });
  await screenshot(page, '02-running');
});

test('camera denied → explains how to re-enable, and Try again works (criterion 3)', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const getUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    let attempts = 0;
    navigator.mediaDevices.getUserMedia = (c) =>
      attempts++ === 0
        ? Promise.reject(new DOMException('Permission denied', 'NotAllowedError'))
        : getUserMedia(c);
  });
  await page.goto('/?hands=scripted');
  await page.getByRole('button', { name: 'Start' }).click();
  const problem = page.locator('#problem');
  await expect(problem).toBeVisible();
  await expect(problem).toContainText('Camera access is blocked');
  await expect(problem).toContainText('allow the camera');
  await screenshot(page, '03-camera-denied');

  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('#top-bar')).toBeVisible();
  expect((await state(page)).screen).toBe('hidden');
});

test('no camera → says so (criterion 4)', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('Requested device not found', 'NotFoundError'));
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('#problem')).toContainText('No camera was found');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await screenshot(page, '04-no-camera');
});

test('not a secure context → says why the camera cannot work (criterion 4)', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'isSecureContext', { value: false }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('#problem')).toContainText('secure page');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeHidden();
});

test('hand model fails to load → error message, live dot not green (criterion 5)', async ({
  page,
}) => {
  await page.route('**/hand_landmarker.task', (route) =>
    route.fulfill({ status: 404, body: 'gone' }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('#banner')).toContainText('Hand tracking couldn’t load', {
    timeout: 30_000,
  });
  await expect(page.locator('.live-dot')).toHaveAttribute('data-status', 'error');
  await screenshot(page, '05-model-failed');
});
