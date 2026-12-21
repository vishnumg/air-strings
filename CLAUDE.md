# AirStrings

Client-side web app: play virtual strings drawn over the mirrored webcam with
hand tracking (MediaPipe) and Karplus–Strong audio. No server.

## Commands

```sh
npm install
npm run dev                                    # http://localhost:5173
npm run lint && npm run typecheck && npm test  # fast checks
npm run build                                  # tsc + vite build → dist/
npx playwright install --with-deps chromium    # once
npm run e2e                                    # builds, serves on :4173, runs Playwright
```

CI (`.github/workflows/ci.yml`) runs all of the above. Screenshots from e2e go
to `test-results/screenshots/`.

## Layout

- `src/types.ts`: shared `Vec2`, `Hand`, `HandsFrame`, `Viewport`.
- `src/tracking/`: hand input. `HandSource` interface; `MediaPipeSource` (real),
  `ScriptedSource` (`?hands=scripted`, for tests); pinch hysteresis; One-Euro smoothing.
- `src/interaction/`: the pure `step(scene, frame, viewport) → { scene, events }`
  (drawing, placing, strumming). All game logic lives here.
- `src/music/notes.ts`: string length → note. Notes are computed from length, never stored.
- `src/audio/`: `AudioEngine` (AudioContext, mute, analyser) and the pure `karplusStrong()`.
- `src/render/`: stateless canvas drawing, camera start-up (`video.ts`).
- `src/ui/`: start screen, top bar, CSS. No framework; markup is in `index.html`.

## Conventions

- Keep `interaction/`, `music/` and `karplusStrong.ts` pure (no DOM, no time
  reads): pass time in through `HandsFrame.t`. Unit-test them in `tests/unit/`.
- Coordinates everywhere after tracking are canvas CSS px, already mirrored.
- The glow (`render/envelope.ts`) and the sound share `DECAY_TAU`; change it in one place.
- `public/models/hand_landmarker.task` is the committed MediaPipe model; the WASM
  runtime is copied from `node_modules` by `vite.config.ts`. Don't load either from a CDN.
- Pin `@mediapipe/tasks-vision` exactly; the WASM and JS must match.
- TypeScript is pinned to 6.0.x because typescript-eslint doesn't support 7 yet.
- New UI: give e2e tests a role/label or `data-testid` to find it, and expose
  any state they need through `window.__airstrings.state()` in `src/main.ts`.
- To check a change in the browser, use `.claude/skills/verify-air-strings/`.
