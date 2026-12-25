---
name: verify-air-strings
description: Check AirStrings in headless Chromium the way a player would (start, camera permission, draw, strum, mute, real model load) with screenshots. Use before opening a pull request that changes the app.
---

# Verify AirStrings

## Launch

```sh
npm ci
npx playwright install --with-deps chromium
npm run build
node node_modules/vite/bin/vite.js preview --port 4173 --strictPort > /tmp/air-strings-preview.log 2>&1 &
echo $! > /tmp/air-strings-preview.pid   # the server itself, so cleanup kills only it
```

Ready when `curl -sf http://localhost:4173/ > /dev/null` succeeds.

Launch Chromium with `--use-fake-ui-for-media-stream`,
`--use-fake-device-for-media-stream` and `--autoplay-policy=no-user-gesture-required`
(a fake camera showing a green test pattern, permission auto-granted).

## Drive

The whole check is automated: `npm run e2e` (it starts its own server on 4173,
or reuses the one above). For a by-hand look, write a short Playwright script:

- Start screen: heading "AirStrings", button "Start" (`getByRole('button', { name: 'Start' })`).
- Problems: `#problem` text, `data-problem` = `denied | no-camera | in-use | insecure`;
  the button becomes "Try again". Stub `navigator.mediaDevices.getUserMedia` in
  `page.addInitScript` to reject with `NotAllowedError` / `NotFoundError`.
- Running: `#top-bar` visible; `.live-dot[data-status]` = `off | live | error`;
  button "Mute"/"Unmute" with `aria-pressed`; buttons "Undo" and "Clear strings"
  (`disabled` while `strings` is empty), and Ctrl+Z (Cmd+Z if `navigator.platform` is Mac). Model failure shows `#banner`.
- Scripted hands: open `/?hands=scripted`, press Start, wait for
  `window.__airstrings.state().live === 'live'`, then
  `window.__airstrings.pushHands({ hands: [{ id: 0, tips: [thumb, index, middle, ring, little], pinching: true }] })`
  with points in CSS px. Two pinching hands draw; release one to place; push
  an open hand's tips on one side then the other of a string to pluck.
- Read results with `window.__airstrings.state()`: `strings` (id, colour, note),
  `gesture`, `provisionalNote`, `plucks`, `audioPeak` (> 0 shortly after an
  unmuted pluck), `renderFrames`, `handFrames`, `live`, `screen`, `problem`,
  `graphics` (`{ kind: 'webgl' | 'canvas', why }`), `glRenderer`, `bloom`
  (`{ on, reason }`) and `drawnStrings`.
- Renderer: headless Chromium only has SwiftShader, so the app draws with Pixi's
  Canvas 2D renderer and no bloom (`why: 'software-gl'`). To see the WebGL path
  with bloom (what a GPU gets), add `&renderer=webgl&bloom=on`: expect only a few
  frames a second there, it's software GL. A WebGL canvas can only be read inside
  the frame that drew it: read pixels with `pixel()` from `tests/e2e/helpers.ts`
  (it reads right after the app's next frame), or take screenshots.
- Real model: open `/` without `?hands`, press Start, wait (up to ~60 s) for
  `data-status="live"` and `handFrames` to rise. Check no requests leave localhost.
  `state().trackingDelegate` says GPU or CPU (CPU in headless: software WebGL).
- Tracking failure mid-session: with the real model live, call
  `window.__airstrings.failTracking()` (the worker throws on its next frame); the dot
  goes to `data-status="error"` and `#banner` says "Hand tracking stopped".
- Frame rate: with the real model running, count rAF callbacks in the page over a
  few seconds and compare with `renderFrames` and `handFrames` deltas; renders should
  match refreshes (~60/s) and hand frames be fewer. `npm run e2e` does this in the
  `frame-rate` project and prints `real model, per second: {...}`.

## Evidence

`npm run e2e` saves screenshots to `test-results/screenshots/` (start screen,
running, denied, no camera, model failed, fingertips, provisional string,
placed string, eight strings, plucked, muted, tracking stopped, WebGL provisional and
placed strings with bloom, no WebGL). Read them; attach the relevant ones to the PR. Failure traces are in `test-results/artifacts/`.

Not checkable headless: real hands on a real camera, how the audio sounds,
frame rate on a real device, and WebGL with bloom on a real GPU. Ask the person
to try those (with and without `?delegate=gpu`).

## Cleanup

```sh
kill "$(cat /tmp/air-strings-preview.pid)" && rm /tmp/air-strings-preview.pid
```

Keep `test-results/` for the evidence.
