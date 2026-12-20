// Copies the MediaPipe vision WASM runtime from node_modules into
// public/mediapipe so it is served (and precached) from our own origin.
// Only the non-module variant is copied: it is the one FilesetResolver's
// default and tracking.ts load.
import { copyFile, mkdir } from 'node:fs/promises';

const FILES = ['vision_wasm_internal.js', 'vision_wasm_internal.wasm'];
const src = new URL('../node_modules/@mediapipe/tasks-vision/wasm/', import.meta.url);
const dest = new URL('../public/mediapipe/', import.meta.url);

await mkdir(dest, { recursive: true });
for (const f of FILES) await copyFile(new URL(f, src), new URL(f, dest));
console.log(`Copied ${FILES.join(', ')} to public/mediapipe/`);
