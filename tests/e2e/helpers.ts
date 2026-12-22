import type { Page } from '@playwright/test';

export type Point = { x: number; y: number };
export type AppState = {
  screen: 'start' | 'starting' | 'problem' | 'hidden';
  problem: string | null;
  live: 'off' | 'live' | 'error';
  trackingDelegate: 'GPU' | 'CPU' | null;
  muted: boolean;
  gesture: 'idle' | 'drawing';
  provisionalNote: string | null;
  strings: { id: number; colour: string; note: string; a: Point; b: Point }[];
  renderFrames: number;
  handFrames: number;
  plucks: number;
  recentNotes: string[];
  audioPeak: number;
  graphics:
    | { kind: 'webgl' | 'canvas'; why: 'hardware-gl' | 'software-gl' | 'no-webgl' | 'forced' }
    | 'failed'
    | 'starting';
  glRenderer: string | null;
  bloom: { on: boolean; reason: string } | null;
  drawnStrings: number;
};

type ScriptedHand = { id: 0 | 1; tips: Point[]; pinching?: boolean };

declare global {
  interface Window {
    __airstrings: {
      state: () => AppState;
      pushHands: (frame: { t?: number; hands: ScriptedHand[] }) => void;
      failTracking: () => void;
    };
  }
}

export const state = (page: Page): Promise<AppState> =>
  page.evaluate(() => window.__airstrings.state());

/** A pinching hand: thumb and index tips meet at `at`; other tips curled nearby. */
export const pinchingHand = (id: 0 | 1, at: Point): ScriptedHand => ({
  id,
  pinching: true,
  tips: [at, at, ...[1, 2, 3].map((i) => ({ x: at.x + 10 * i, y: at.y + 40 }))],
});

/** An open hand with fingertips spread horizontally around `at`, thumb off to the side. */
export const openHand = (id: 0 | 1, at: Point): ScriptedHand => ({
  id,
  tips: [
    { x: at.x - 80, y: at.y + 60 },
    ...[0, 1, 2, 3].map((i) => ({ x: at.x + 25 * i, y: at.y })),
  ],
});

export async function push(page: Page, hands: ScriptedHand[], t?: number): Promise<void> {
  await page.evaluate(({ hands, t }) => window.__airstrings.pushHands({ hands, t }), { hands, t });
}

/** Open the app with scripted hands (plus any `query`), press Start and wait until it's live. */
export async function startScripted(page: Page, query = ''): Promise<void> {
  await page.goto(`/?hands=scripted${query}`);
  await page.getByRole('button', { name: 'Start' }).click();
  await page.waitForFunction(() => window.__airstrings.state().live === 'live');
}

/** Draw a string with both hands from a to b, then release. */
export async function drawString(page: Page, a: Point, b: Point): Promise<void> {
  await push(page, [pinchingHand(0, a), pinchingHand(1, b)]);
  await push(page, [pinchingHand(0, a), { ...pinchingHand(1, b), pinching: false }]);
  await push(page, []);
}

/**
 * RGBA of the drawing canvas's pixel at CSS position p, read right after the app
 * draws its next frame, whichever renderer draws (premultiplied alpha). WebGL only
 * holds the frame inside the frame's own task, so it can't be read any later.
 */
export async function pixel(page: Page, p: Point): Promise<number[]> {
  return page.evaluate(
    ({ x, y }) =>
      new Promise<number[]>((resolve) => {
        const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
        const dpr = canvas.width / canvas.clientWidth;
        const [px, py] = [Math.round(x * dpr), Math.round(y * dpr)];
        const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
        const read = (): number[] => {
          if (!gl) return Array.from(canvas.getContext('2d')!.getImageData(px, py, 1, 1).data);
          const out = new Uint8Array(4);
          gl.readPixels(px, canvas.height - 1 - py, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
          return Array.from(out);
        };
        const raf = window.requestAnimationFrame;
        window.requestAnimationFrame = (cb) =>
          raf((t) => {
            window.requestAnimationFrame = raf;
            cb(t);
            resolve(read());
          });
      }),
    p,
  );
}

export const screenshot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/screenshots/${name}.png` });

/** Wait until the app has drawn at least one more frame. */
export async function nextFrame(page: Page): Promise<void> {
  const before = (await state(page)).renderFrames;
  await page.waitForFunction((n) => window.__airstrings.state().renderFrames > n, before);
}
