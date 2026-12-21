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

/** Open the app with scripted hands, press Start and wait until it's live. */
export async function startScripted(page: Page): Promise<void> {
  await page.goto('/?hands=scripted');
  await page.getByRole('button', { name: 'Start' }).click();
  await page.waitForFunction(() => window.__airstrings.state().live === 'live');
}

/** Draw a string with both hands from a to b, then release. */
export async function drawString(page: Page, a: Point, b: Point): Promise<void> {
  await push(page, [pinchingHand(0, a), pinchingHand(1, b)]);
  await push(page, [pinchingHand(0, a), { ...pinchingHand(1, b), pinching: false }]);
  await push(page, []);
}

/** RGBA of the canvas pixel at CSS position p. */
export async function pixel(page: Page, p: Point): Promise<number[]> {
  return page.evaluate(({ x, y }) => {
    const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
    const dpr = canvas.width / canvas.clientWidth;
    const data = canvas
      .getContext('2d')!
      .getImageData(Math.round(x * dpr), Math.round(y * dpr), 1, 1).data;
    return Array.from(data);
  }, p);
}

export const screenshot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/screenshots/${name}.png` });
