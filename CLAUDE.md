# AirStrings

Client-side web app: play virtual strings drawn over the mirrored webcam with
hand tracking (MediaPipe) and Karplus–Strong audio. No server.

## Commands

```sh
npm install
npm run dev                                    # http://localhost:5173
npm run lint && npm run typecheck && npm test  # fast checks
npm run build                                  # tsc + vite build → dist/
npm run build:pages                            # same, with base /air-strings/ for GitHub Pages
npx playwright install --with-deps chromium    # once
npm run e2e                                    # builds, serves on :4173, runs Playwright
npm run e2e:clip -- <video> [--delegate cpu|gpu] [--headless]  # local only, see below
```

CI (`.github/workflows/ci.yml`) runs all of the above. Screenshots from e2e go
to `test-results/screenshots/`.

Deploy: `.github/workflows/pages.yml` publishes `npm run build:pages` to
https://vishnumg.github.io/air-strings/ on push to `main` (only `main` deploys).
Needs the one-time repo setting Settings → Pages → Source: GitHub Actions.

## Testing with your own webcam clip

`npm run e2e:clip -- ~/Videos/Webcam/clip.webm` (`scripts/clip-e2e.mjs`) converts a
recorded clip with ffmpeg (system, else the `ffmpeg-static` devDependency) to a 30 fps
MJPEG in a temp dir, runs the `clip` Playwright project (`tests/e2e/clip.spec.ts`) with
Chrome's `--use-file-for-fake-video-capture` on it, then deletes it. Headed by default,
so it measures the real GPU. The spec skips unless `AIRSTRINGS_CLIP_FILE` is set (CI,
`npm run e2e`). It watches one whole pass of the looping clip after the model loads,
asserts a string placed and plucked, renders == refreshes and refreshes > 50/s, and
always prints a JSON summary (also `test-results/clip/summary.json`, with screenshots):
`{"delegate":"GPU","gpuRenderer":"ANGLE (...)","refreshesPerSec":59.9,"rendersPerSec":59.9,
"handFramesPerSec":29.7,"maxFrameGapMs":21,"stringsPlaced":1,"plucks":3,"notes":["E3",...]}`.
Never commit a clip or its conversion: the repo is public (`.gitignore` has `*.webm`,
`*.mjpeg`, `*.y4m`). Without real hands (e.g. a synthetic `testsrc2` clip) the hand
assertions fail but handFrames > 0 shows the pipeline works.

## Benchmarking tracking

`npm run bench:tracking -- <clip.webm> [--headless] [--seconds 15]`
(`scripts/bench-tracking.mjs`) compares tracking architectures on the same clip (converted
by `scripts/lib/clip.mjs`, shared with `e2e:clip`). Each run gets a fresh headed browser
(real GPU) on the dev-only page `bench/tracking.html`, served by the vite dev server. Not
in `npm run build`: vite only builds `index.html`, and nothing in `src/` imports `bench/`.
The variants are in `bench/variants.ts`:

- `main-video`: `detectForVideo(<video>)` on the main thread, on new frames, capped at
  30/s (`bench/cadence.ts`).
- `worker-bitmap`: the app today.
- `worker-videoframe`: a worker sent `new VideoFrame(video)`.

Each runs with GPU and with CPU. Then the best GPU variant runs once more with
GPU-first-then-CPU. Every run draws eight long strings plus fingertips with the real
renderer each frame, warms up for 3 s, then measures refreshes, renders and hand frames
per second, inference and capture→result latency (p50/p95), the longest long task, the
longest frame gap, the share of frames with hands, the delegate used, the WebGL renderer
and any errors. A failed run is recorded and the bench carries on. It prints a table and
writes `test-results/bench/tracking.json`. Headless numbers are SwiftShader and mean
nothing for the decision; only headed runs on real hardware count.

## Layout

- `src/types.ts`: shared `Vec2`, `Hand`, `HandsFrame`, `Viewport`.
- `src/tracking/`: hand input. `HandSource` interface; `ScriptedSource` (`?hands=scripted`,
  for tests); `MediaPipeSource` (real) sends camera ImageBitmaps to `landmarker.worker.ts`,
  which runs HandLandmarker; `HandTracker` (pure) turns detections into Hands with stable
  ids, One-Euro smoothing and pinch hysteresis.
- `src/interaction/`: the pure `step(scene, frame, viewport) → { scene, events }`
  (drawing, placing, strumming). All game logic lives here.
- `src/music/notes.ts`: string length → note. Notes are computed from length, never stored.
- `src/audio/`: `AudioEngine` (AudioContext, mute, analyser) and the pure `karplusStrong()`.
- `src/render/`: drawing with PixiJS v8 (`renderer.ts`, `glow.ts`, `labels.ts`), renderer and
  bloom choice (`quality.ts`), pluck pulse (`envelope.ts`), camera start-up (`video.ts`).
- `src/ui/`: start screen, top bar (undo, clear, mute; `TopBar.stringCount` enables
  undo/clear, `main.ts` owns the Ctrl/Cmd+Z shortcut), CSS. No framework; markup is in `index.html`.

## Conventions

- Keep `interaction/`, `music/` and `karplusStrong.ts` pure (no DOM, no time
  reads): pass time in through `HandsFrame.t`. Unit-test them in `tests/unit/`.
- Coordinates everywhere after tracking are canvas CSS px, already mirrored.
- The glow (`render/envelope.ts`) and the sound share `DECAY_TAU`; change it in one place.
- Worker failures after start-up (error reply, `error`/`messageerror` event) are fatal:
  `MediaPipeSource` stops and calls `onFail`, and the page shows the banner. Don't add retries.
- Rendering is PixiJS v8 on the transparent `#stage` canvas, with bloom from `pixi-filters`.
  The camera stays a DOM `<video>` under it, mirrored by CSS; never upload it into Pixi as a
  texture. main.ts owns the only frame loop and calls `Renderer.render(scene, hands, viewport,
t)` from its rAF (Pixi's ticker doesn't run; its system ticker is stepped from `render()`).
- The renderer derives every frame from its arguments. It may cache display objects per
  string id (and must destroy those of removed strings), but create no display objects,
  Graphics geometry or Text per frame: rebuild a string's geometry only when its inputs
  change, share fixed shapes as cached `GraphicsContext`s, and set a label's text only when
  the note changes. Labels sit in their own layer above the bloom, sharp.
- Bloom: glowing shapes are drawn a second time into a bloom layer, blurred by
  `KawaseBlurFilter` at `BLOOM_RESOLUTION` (0.5) over a fixed full-screen `filterArea`, and
  added under the sharp shapes; skipped when there's nothing to glow. Keep it at reduced
  resolution: real tracking with `?delegate=gpu` shares the GPU.
- Software GL fallback (`render/quality.ts`): on software WebGL (SwiftShader, llvmpipe… the
  `SOFTWARE_RENDERER` regex in `tracking/delegate.ts`) or no WebGL, draw with Pixi's Canvas
  2D renderer and no bloom; Pixi WebGL there costs ~190 ms/frame for eight strings at 2×
  (~280 ms with bloom) against ~12 ms. Without WebGL the banner says so. With WebGL, a
  governor turns bloom off for good after ~4 s under 45 frames/s. `?renderer=webgl|canvas`
  and `?bloom=on|off` override both, to compare on a device; `state()` reports `graphics`,
  `glRenderer` and `bloom`. Headless e2e therefore runs the Canvas 2D path by default;
  `tests/e2e/renderer.spec.ts` forces WebGL with bloom to check that path draws.
- No `shadowBlur` (or `filter: blur`) in anything drawn per frame: on a long line it blurs the
  line's whole bounding box, near full-screen at 2× DPR, so each string cost ~55 ms/frame.
  Without bloom, glow is layered faint wide strokes (`render/glow.ts`). The frame-rate test
  "eight long placed strings cost about the same per frame as none" (1515×1065 @2×, in
  `tests/e2e/frameRate.spec.ts`) guards drawing cost on the path the app picks headless.
- `?delegate=cpu|gpu` forces the MediaPipe delegate (`tracking/delegate.ts`), to compare
  them on a real device.
- Never run inference on the main thread: drawing must keep the display rate
  (`tests/e2e/frameRate.spec.ts`, its own Playwright project, checks this with the real model).
- `public/models/hand_landmarker.task` is the committed MediaPipe model; the WASM
  runtime (`vision_wasm_module_internal.*`, the ES-module flavour the module worker
  needs) is copied from `node_modules` by `vite.config.ts`. Don't load either from a CDN.
  The worker gets absolute asset URLs from the page, since its own URL is under `assets/`.
- The app must work under a subpath (`/air-strings/` on Pages). `vite.config.ts` reads
  `BASE_PATH` (unset: relative `./`, used by dev, preview and e2e). Build runtime URLs from
  `import.meta.env.BASE_URL`, never a leading `/models/...`. The e2e `pages` project
  (`tests/e2e/pages.spec.ts`) builds with the Pages base into `dist-pages/`, serves it under
  `/air-strings/` on :4174 and fails on any request outside the subpath.
- Headless Chromium has only software WebGL, so tracking there uses the CPU delegate
  (`tracking/delegate.ts`); GPU on real hardware can't be checked in CI.
- Pin `@mediapipe/tasks-vision` exactly; the WASM and JS must match.
- TypeScript is pinned to 6.0.x because typescript-eslint doesn't support 7 yet.
- New UI: give e2e tests a role/label or `data-testid` to find it, and expose
  any state they need through `window.__airstrings.state()` in `src/main.ts`.
- To check a change in the browser, use `.claude/skills/verify-air-strings/`.
