# AirStrings

Play virtual strings in the air in front of your webcam. Pinch with both hands to
draw a string between them, let go to place it, then swipe a fingertip across it
to pluck it. Longer strings play lower notes, snapped to C major pentatonic.

**Play it at https://vishnumg.github.io/air-strings/**

Everything runs in your browser: hand tracking (MediaPipe HandLandmarker) and
sound (Karplus–Strong synthesis) happen on your machine, and the camera feed
never leaves it. The tracking model and its WASM runtime are served from this
app, so nothing is fetched from Google at run time. Tracking runs in a Web
Worker (GPU-accelerated when WebGL is hardware-backed), so drawing keeps your
display's frame rate even when tracking is slower.

Stack: TypeScript and Vite, no framework; PixiJS v8 (WebGL) with `pixi-filters` bloom
for drawing over the camera video (Canvas 2D without bloom on software-only WebGL);
MediaPipe HandLandmarker; Web Audio. Tests: Vitest and Playwright.

## How to play

1. Open the app and press **Start**, then allow the camera.
2. Pinch (thumb tip to index tip) with **both** hands. A cyan string appears
   between them, labelled with the note it will play.
3. Release either hand to place it. Strings shorter than 8% of the screen
   diagonal are discarded; placing a 9th removes the oldest.
4. Swipe an index, middle, ring or little fingertip across a string to pluck
   it. Faster swipes are louder.
5. To remove strings, use the top bar: **Undo** (curved arrow) removes the
   string placed last, and pressing it again removes the one before;
   **Clear** (bin) removes them all. Ctrl+Z (Cmd+Z on a Mac) does the same as
   Undo. Both buttons are greyed out while no strings are placed. A note that
   is already sounding rings out.
6. The speaker icon in the top bar mutes and unmutes.

Desktop Chrome, Edge and Firefox are supported; Safari and mobile are best
effort. The camera needs a secure page: `https://` or `http://localhost`.

## Develop

Needs Node 24 (see `.nvmrc`).

```sh
npm install
npm run dev        # http://localhost:5173
```

| Command               | What it does                                                                                                     |
| --------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `npm run dev`         | Dev server with hot reload                                                                                       |
| `npm run build`       | Type-check and build to `dist/`                                                                                  |
| `npm run build:pages` | Same, for GitHub Pages: assets served under `/air-strings/` (`BASE_PATH=/air-strings/`)                          |
| `npm run preview`     | Serve the built `dist/` on http://localhost:4173                                                                 |
| `npm run lint`        | ESLint and Prettier check (`npm run format` fixes formatting)                                                    |
| `npm run typecheck`   | TypeScript, no output                                                                                            |
| `npm test`            | Unit tests (Vitest)                                                                                              |
| `npm run e2e`         | Browser tests (Playwright, Chromium with a fake camera). First run `npx playwright install --with-deps chromium` |
| `npm run e2e:clip`    | Replay your own webcam clip through the real model (local only, see below)                                       |

Add `?renderer=webgl|canvas` or `?bloom=on|off` to override the automatic choice of
renderer and bloom (for example to compare them on your machine).

Open `http://localhost:5173/?hands=scripted` to replace hand tracking with
scripted input: `window.__airstrings.pushHands({ hands: [...] })` feeds hands
in screen pixels, and `window.__airstrings.state()` reads the app's state.
The end-to-end tests drive the app this way.

## Testing with your own webcam clip

`npm run e2e:clip` replays a recording of yourself playing through the real
hand model, as Chrome's camera, on your own machine and GPU:

```sh
npm run e2e:clip -- ~/Videos/Webcam/2026-12-21-151813.webm             # headed, auto delegate
npm run e2e:clip -- ~/Videos/Webcam/2026-12-21-151813.webm --delegate gpu
npm run e2e:clip -- ~/Videos/Webcam/2026-12-21-151813.webm --headless  # software WebGL, CPU delegate
```

Record a clip in which you pinch with both hands to place a string, then strum it.
The script (`scripts/clip-e2e.mjs`) converts the clip to a 30 fps MJPEG file
(at most 1280 px wide, not mirrored: the app mirrors itself) in a temp directory
outside the repo, runs `tests/e2e/clip.spec.ts` with
`--use-file-for-fake-video-capture` pointing at it, and deletes the file
afterwards. It uses your system `ffmpeg` if there is one (`sudo apt install ffmpeg`),
otherwise the `ffmpeg-static` devDependency. Chrome loops the file, so the test
waits for the model to load and then watches one whole pass. It passes if at least
one string is placed and plucked, the app draws on every display refresh, and
refreshes stay above 50/s. Whether it passes or fails, it prints a summary and saves
`test-results/clip/summary.json`, plus screenshots at 25/50/75% of the pass and at the end:

```json
{
  "delegate": "GPU",
  "requestedDelegate": "auto",
  "gpuRenderer": "ANGLE (Intel, Mesa Intel(R) Graphics (ADL GT2), OpenGL 4.6)",
  "clipSeconds": 9.4,
  "seconds": 9.41,
  "refreshesPerSec": 59.9,
  "rendersPerSec": 59.9,
  "handFramesPerSec": 29.7,
  "maxFrameGapMs": 21,
  "stringsPlaced": 1,
  "strings": ["E3"],
  "plucks": 3,
  "notes": ["E3", "E3", "E3"],
  "screenshots": "test-results/clip"
}
```

(Illustrative values.) Without a clip, the spec is skipped, so CI and `npm run e2e` skip it.

**Never commit a clip or its conversion: this repository is public.** Keep clips
outside the repo; `.gitignore` also ignores `*.webm`, `*.mjpeg` and `*.y4m` as a safety net.

## Deploy

`.github/workflows/pages.yml` builds with `npm run build:pages` and publishes
`dist/` to GitHub Pages on every push to `main` (or by hand from the Actions tab).
Only code on `main` is deployed. One-time setup: in the repository's
**Settings → Pages**, set **Source** to **GitHub Actions**.

`npm run e2e` also checks the Pages build: its `pages` project serves it under
`/air-strings/` on port 4174 and runs the real model there.
