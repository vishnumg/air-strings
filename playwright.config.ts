import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
// The GitHub Pages build, served under its subpath like https://vishnumg.github.io/air-strings/.
const PAGES_PORT = 4174;
const PAGES_BASE = '/air-strings/';

const chromium = {
  ...devices['Desktop Chrome'],
  viewport: { width: 1280, height: 720 },
  launchOptions: {
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
    ],
  },
};

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results/artifacts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1280, height: 720 },
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: /(frameRate|pages|clip)\.spec\.ts/,
      use: chromium,
    },
    {
      // Timing-sensitive: runs alone, after the rest.
      name: 'frame-rate',
      testMatch: /frameRate\.spec\.ts/,
      dependencies: ['chromium', 'pages'],
      fullyParallel: false,
      use: chromium,
    },
    {
      // `npm run e2e:clip -- <video>` (scripts/clip-e2e.mjs): replays a local webcam clip
      // as the camera. Skipped unless AIRSTRINGS_CLIP_FILE is set.
      name: 'clip',
      testMatch: /clip\.spec\.ts/,
      use: {
        ...chromium,
        launchOptions: {
          args: [
            ...chromium.launchOptions.args,
            ...(process.env.AIRSTRINGS_CLIP_FILE
              ? [`--use-file-for-fake-video-capture=${process.env.AIRSTRINGS_CLIP_FILE}`]
              : []),
          ],
        },
      },
    },
    {
      name: 'pages',
      testMatch: /pages\.spec\.ts/,
      use: { ...chromium, baseURL: `http://localhost:${PAGES_PORT}${PAGES_BASE}` },
    },
  ],
  webServer: [
    {
      command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: `npx vite build --outDir dist-pages && npx vite preview --outDir dist-pages --port ${PAGES_PORT} --strictPort --bypass-lock`,
      env: { BASE_PATH: PAGES_BASE },
      url: `http://localhost:${PAGES_PORT}${PAGES_BASE}`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
