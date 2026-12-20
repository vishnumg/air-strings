# AirStrings

Browser air-guitar: webcam + MediaPipe hand tracking + Web Audio synth. Static Vite +
strict TypeScript app, plain DOM, no backend. Deployed to GitHub Pages at `/air-strings/`.

## Commands

```sh
npm ci
npm run dev            # http://localhost:5173/air-strings/
npm run lint           # eslint + prettier --check (npm run format to fix)
npm run typecheck
npm test               # vitest, unit tests in src/**/*.test.ts
npm run build          # dist/
npm run test:e2e       # playwright: builds, serves on :4173, fake camera
npx playwright install --with-deps chromium firefox   # once
```

CI (`.github/workflows/ci.yml`) runs lint, typecheck, test, build, e2e, then deploys `main`.

## Layout

- `src/main.ts`: the one per-frame loop: detect → assign hands → chord step → strum step →
  synth → draw.
- `src/gestures/`: pure gesture logic (no DOM, MediaPipe or audio). Unit-tested with
  hand-built landmarks from `testHands.ts`. Coordinates are normalised and mirrored
  (x = 0 is the left of what the player sees).
- `src/tracking.ts`: the only module that imports `@mediapipe/tasks-vision`.
- `src/audio/`: `karplus.ts` renders notes, `chords.ts` voicings, `synth.ts` Web Audio.
- `src/ui/`: start screen, HUD, canvas overlay. No game state lives here.
- `e2e/`: Playwright. Projects: `chromium` (full), `firefox` (load + Start only: headless
  Firefox has no WebGL so MediaPipe can't track there), `firefox-denied` (camera blocked).

## Conventions and traps

- Nothing may load from another origin (CSP in `index.html`, checked by e2e). MediaPipe's
  WASM is copied into `public/mediapipe/` by `scripts/copy-wasm.mjs` on `predev`/`prebuild`
  (gitignored); the model `public/models/hand_landmarker.task` is committed, pinned by
  SHA-256 in `scripts/fetch-model.mjs`. Upgrading tasks-vision: check which WASM file the
  loader requests and that the CSP still holds.
- tasks-vision sends usage logs to `odml.pa.googleapis.com` with no off switch; the CSP's
  `connect-src 'self'` is what blocks it. Don't loosen `connect-src`.
- Any new runtime asset must match `workbox.globPatterns` in `vite.config.ts` or offline
  breaks (`e2e/offline.spec.ts` catches it).
- TypeScript is pinned to 6.0.x because typescript-eslint doesn't support 7 yet.
- Headless Chromium reports a never-granted camera as `NotSupportedError`, not
  `NotAllowedError`; the denied-camera test therefore runs in Firefox.
- To check the app as a user would, use `.claude/skills/verify-air-strings`.
