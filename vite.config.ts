import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: '/air-strings/',
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      // An external registerSW.js: the page's CSP forbids inline scripts.
      injectRegister: 'script',
      manifest: false,
      workbox: {
        // Precache the app, the MediaPipe WASM and the hand model so the app works offline.
        globPatterns: ['**/*.{html,js,css,wasm,task}'],
        // The WASM is 13.8 MB, over the 2 MiB default; the build fails without this.
        maximumFileSizeToCacheInBytes: 20 * 1024 * 1024,
      },
    }),
  ],
  test: {
    include: ['src/**/*.test.ts'],
  },
});
