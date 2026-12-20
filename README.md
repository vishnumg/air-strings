# AirStrings

Play a guitar in the air. Your webcam watches your hands: your left hand holds a chord shape,
your right hand strums. Everything runs in the browser tab: no install, no account, no server.
After the first visit it works offline.

**Play it:** https://vishnumg.github.io/air-strings/ (desktop Chrome or Firefox, with a webcam)

![Start screen](docs/screenshots/start.png)

## How to play

1. Open the app and press **Start**. Allow the camera when the browser asks.
2. Step back until the camera sees both hands. The video is mirrored, like a mirror.
3. **Left hand: pick a chord.** Face your palm to the camera and hold up fingers (the thumb
   doesn't matter). Hold the pose for a moment; the chord shows in the top-left corner.

   | Chord | Hold up                          |
   | ----- | -------------------------------- |
   | C     | Index finger                     |
   | G     | Index + middle                   |
   | Am    | Index + middle + ring            |
   | F     | All four fingers                 |
   | —     | Fist (clears the chord, silence) |

4. **Right hand: strum.** Swipe your index fingertip down or up through the orange
   **strum zone** on the right side of the screen. A downstroke plays the strings low to
   high, an upstroke high to low. Swipe faster to play louder. The zone and chord flash on
   every stroke.

Tips: good, even light on your hands helps tracking. Keep the chord hand on the left half of
the screen and the strumming hand on the right.

## Run it locally

Needs Node 24 (see `.nvmrc`).

```sh
npm install
npm run dev          # http://localhost:5173/air-strings/
```

`localhost` counts as a secure origin, so the camera works without https.

| Command             | What it does                                                    |
| ------------------- | --------------------------------------------------------------- |
| `npm run dev`       | Dev server with hot reload                                      |
| `npm run build`     | Static build in `dist/`                                         |
| `npm run preview`   | Serve the build at http://localhost:4173/air-strings/           |
| `npm test`          | Unit tests (gesture, strum and synth logic) with Vitest         |
| `npm run test:e2e`  | Playwright smoke tests (builds and serves the app, fake camera) |
| `npm run lint`      | ESLint and Prettier check                                       |
| `npm run typecheck` | TypeScript                                                      |

The first time you run the e2e tests, install the browsers:
`npx playwright install --with-deps chromium firefox`.

## Deploy

Every push to `main` runs CI and, if it passes, deploys `dist/` to GitHub Pages.
One-time setup: in the repository's **Settings → Pages**, set **Source** to
**GitHub Actions**.

The app is built for the path `/air-strings/` (`base` in `vite.config.ts`); change it if you
host it somewhere else.

## How it works

- **Hand tracking:** [MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker)
  (`@mediapipe/tasks-vision`) runs in the page on WebAssembly, using the GPU through WebGL
  when it can and the CPU otherwise. It needs WebGL either way.
- **Chords:** a finger counts as raised when its tip is clearly further from the wrist than
  its middle joint. A new chord takes effect after the pose holds for 4 frames (~130 ms), so
  passing shapes don't flicker the chord.
- **Strumming:** a stroke fires when the right index fingertip crosses the middle line of the
  strum zone fast enough, at most once every 120 ms.
- **Sound:** a Karplus-Strong plucked-string synth on the Web Audio API. Notes are rendered
  once when you press Start, so a strum only schedules buffers.
- **Offline:** a service worker precaches the app, the MediaPipe WASM and the hand model
  (about 22 MB in total, downloaded once).

## Privacy

The camera image never leaves your computer. The page's Content-Security-Policy only allows
requests to its own origin. That also blocks the usage logging that the MediaPipe library
tries to send to Google once a minute, so you may see a "Content Security Policy" error about
`odml.pa.googleapis.com` in the browser console. It is expected.

## Troubleshooting

- **"Camera access was blocked"**: allow the camera from the icon in the address bar, then
  press Retry.
- **"Hand tracking needs WebGL"**: turn on hardware acceleration in the browser settings.
- **No sound**: check the tab isn't muted, and hold a chord (the chord box must not show —).

## Licence

MIT. The hand landmarker model and MediaPipe are © Google, Apache-2.0.
