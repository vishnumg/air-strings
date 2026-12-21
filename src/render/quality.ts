import { isSoftwareRenderer } from '../tracking/delegate';

export type GraphicsKind = 'webgl' | 'canvas';
/**
 * Which Pixi renderer draws, and why:
 * - `hardware-gl`: WebGL on a real GPU, the full look with bloom;
 * - `software-gl`: WebGL exists but is a software rasteriser (SwiftShader, llvmpipe…).
 *   There Pixi's Canvas 2D renderer is several times faster than its WebGL one (in
 *   headless Chromium each WebGL frame is also read back for the software compositor),
 *   and bloom would cost ~90 ms a frame anyway, so draw with Canvas 2D, without bloom;
 * - `no-webgl`: no WebGL at all: Canvas 2D, and the page says so;
 * - `forced`: `?renderer=webgl|canvas` chose it.
 */
export type GraphicsChoice = {
  kind: GraphicsKind;
  why: 'hardware-gl' | 'software-gl' | 'no-webgl' | 'forced';
};

/** The `?renderer=webgl|canvas` page parameter, to compare the two on a device; null otherwise. */
export function rendererOverride(param: string | null): GraphicsKind | null {
  const value = param?.trim().toLowerCase();
  return value === 'webgl' || value === 'canvas' ? value : null;
}

/** Pick the renderer from the WebGL renderer name (null: no WebGL) and `?renderer=`. */
export function chooseGraphics(
  glRenderer: string | null,
  override: GraphicsKind | null,
): GraphicsChoice {
  if (override) return { kind: override, why: 'forced' };
  if (glRenderer === null) return { kind: 'canvas', why: 'no-webgl' };
  if (isSoftwareRenderer(glRenderer)) return { kind: 'canvas', why: 'software-gl' };
  return { kind: 'webgl', why: 'hardware-gl' };
}

/**
 * Why bloom is on or off:
 * - `default`: hardware WebGL, bloom on;
 * - `canvas`: drawing with Canvas 2D, which has no filters;
 * - `software-gl`: the WebGL renderer is a software rasteriser (SwiftShader, llvmpipe…),
 *   where full-screen filter passes cost tens of ms a frame, so bloom starts off;
 * - `slow`: bloom was on but the display rate stayed low, so it was turned off;
 * - `forced`: `?bloom=on|off` chose it, and the governor leaves it alone.
 */
export type BloomReason = 'default' | 'canvas' | 'software-gl' | 'slow' | 'forced';
export type BloomState = { on: boolean; reason: BloomReason };

/** The `?bloom=on|off` page parameter, to compare with and without bloom on a device. */
export function bloomOverride(param: string | null): boolean | null {
  const value = param?.trim().toLowerCase();
  return value === 'on' ? true : value === 'off' ? false : null;
}

/** Bloom at start-up, from the renderer, the WebGL renderer name (null if unknown) and `?bloom=`. */
export function initialBloom(
  kind: GraphicsKind,
  glRenderer: string | null,
  override: boolean | null,
): BloomState {
  if (kind === 'canvas') return { on: false, reason: 'canvas' };
  if (override !== null) return { on: override, reason: 'forced' };
  if (glRenderer && isSoftwareRenderer(glRenderer)) return { on: false, reason: 'software-gl' };
  return { on: true, reason: 'default' };
}

/** Frames are counted over windows this long. */
export const WINDOW_MS = 2000;
/** Below this many frames a second for a whole window, the window counts as slow. */
export const MIN_FPS = 45;
/** This many slow windows in a row turn bloom off (about 4 s). */
export const SLOW_WINDOWS = 2;
/** A gap this long between frames (hidden tab, debugger) restarts the window. */
export const PAUSE_MS = 250;

/**
 * Turns bloom off when the display rate stays low while it's on. Fed the
 * timestamp of every drawn frame; pure, no clock reads. It only ever turns
 * bloom off, never back on, so the look can't flicker between the two.
 */
export class BloomGovernor {
  private state: BloomState;
  private windowStart: number | null = null;
  private last = 0;
  private frames = 0;
  private slowWindows = 0;

  constructor(initial: BloomState) {
    this.state = initial;
  }

  get bloom(): BloomState {
    return this.state;
  }

  frame(tMs: number): void {
    if (!this.state.on || this.state.reason === 'forced') return;
    if (this.windowStart === null || tMs - this.last > PAUSE_MS) {
      this.windowStart = tMs;
      this.last = tMs;
      this.frames = 0;
      return;
    }
    this.last = tMs;
    this.frames++;
    const elapsed = tMs - this.windowStart;
    if (elapsed < WINDOW_MS) return;
    const fps = (this.frames * 1000) / elapsed;
    this.slowWindows = fps < MIN_FPS ? this.slowWindows + 1 : 0;
    this.windowStart = tMs;
    this.frames = 0;
    if (this.slowWindows >= SLOW_WINDOWS) this.state = { on: false, reason: 'slow' };
  }
}
