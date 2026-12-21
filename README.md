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

## How to play

1. Open the app and press **Start**, then allow the camera.
2. Pinch (thumb tip to index tip) with **both** hands. A cyan string appears
   between them, labelled with the note it will play.
3. Release either hand to place it. Strings shorter than 8% of the screen
   diagonal are discarded; placing a 9th removes the oldest.
4. Swipe an index, middle, ring or little fingertip across a string to pluck
   it. Faster swipes are louder.
5. The speaker icon in the top bar mutes and unmutes.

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

Open `http://localhost:5173/?hands=scripted` to replace hand tracking with
scripted input: `window.__airstrings.pushHands({ hands: [...] })` feeds hands
in screen pixels, and `window.__airstrings.state()` reads the app's state.
The end-to-end tests drive the app this way.

## Deploy

`.github/workflows/pages.yml` builds with `npm run build:pages` and publishes
`dist/` to GitHub Pages on every push to `main` (or by hand from the Actions tab).
Only code on `main` is deployed. One-time setup: in the repository's
**Settings → Pages**, set **Source** to **GitHub Actions**.

`npm run e2e` also checks the Pages build: its `pages` project serves it under
`/air-strings/` on port 4174 and runs the real model there.
