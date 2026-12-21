import { defineConfig } from 'vitest/config';
import { viteStaticCopy } from 'vite-plugin-static-copy';

// MediaPipe's WASM runtime ships in the npm package; copy it into the build so
// nothing is fetched from Google at run time. FilesetResolver.forVisionTasks(path, true)
// (in the tracking worker) loads vision_wasm_module_internal.{js,wasm} from the base path given in
// src/tracking/mediapipeSource.ts.
export default defineConfig({
  base: './',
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
