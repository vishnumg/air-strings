import { defineConfig } from 'vitest/config';
import { viteStaticCopy } from 'vite-plugin-static-copy';

// MediaPipe's WASM runtime ships in the npm package; copy it into the build so
// nothing is fetched from Google at run time. FilesetResolver.forVisionTasks(path, true)
// (in the tracking worker) loads vision_wasm_module_internal.{js,wasm} from the base path given in
// src/tracking/mediapipeSource.ts.
//
// BASE_PATH sets the public base for hosting under a subpath: `npm run build:pages`
// builds for GitHub Pages at /air-strings/. Unset, the build uses relative URLs and
// works from the site root (dev, preview, e2e). Runtime asset URLs are built from
// import.meta.env.BASE_URL, so they follow either.
export default defineConfig({
  base: process.env.BASE_PATH || './',
  plugins: [
    viteStaticCopy({
      targets: [
        {
          src: 'node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.*',
          dest: 'mediapipe/wasm',
          rename: { stripBase: true },
        },
      ],
    }),
  ],
  test: {
    include: ['tests/unit/**/*.test.ts'],
  },
});
