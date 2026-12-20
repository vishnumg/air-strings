---
name: verify-air-strings
description: Run AirStrings in headless Chromium with a fake camera and check it the way a player would. Use before opening a pull request that touches the app.
---

# Verify AirStrings

## Launch

```sh
npx playwright install --with-deps chromium firefox   # if browsers are missing
npm run build && npm run preview                      # background; ready when
curl -sf http://localhost:4173/air-strings/ >/dev/null # returns 0
```

`npm run test:e2e` does the build and serve itself (and reuses a server already on :4173
outside CI), so for most changes just run it.

## Drive

Chromium needs `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream` and the
`camera` permission (see `playwright.config.ts`). The fake camera shows a green test
pattern, no hands, so gestures can't be driven end to end; check them with unit tests.

Stable handles:

- Start screen: heading "AirStrings", table "Left-hand chords", button "Start".
- `<body data-status>`: `idle` → `starting` → `tracking`, or `error`.
- `<body data-audio="running">` once the AudioContext is running.
- Error panel: `role="alert"`, `data-kind` = `denied | no-camera | in-use | unsupported |
load | tracking`, button "Retry" for camera errors.
- HUD: `#chord` (chord name or "—"), `#strum-zone`.
- Load failure: `page.route('**/models/hand_landmarker.task', r => r.abort())`.
- Offline: wait for `navigator.serviceWorker.ready`, `context.setOffline(true)`, reload.

To try the synth in a real browser, with `npm run dev` running, click Start and then in
`page.evaluate` `import('/air-strings/src/audio/synth.ts')`, `createSynth(...).resume()`
and `.strum(VOICINGS.G, 'down', 1)`; expect no page errors.

## Evidence

`npm run test:e2e` saves screenshots under `test-results/*/` (`start.png`,
`tracking.png`, `camera-denied.png`). Read them: the camera image must be mirrored (the
fake camera's timestamp reads backwards) and fill the window, with the chord box top
left, the legend bottom left and the dashed strum zone on the right.

Not checkable here: real hand tracking accuracy, audio you can hear, latency, and tracking
in Firefox (no WebGL headless). Say so in the pull request.

## Cleanup

Stop only the preview server you started: `fuser -k 4173/tcp`. Keep `test-results/`.
