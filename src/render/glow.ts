import { Graphics, GraphicsContext } from 'pixi.js';
import type { Vec2 } from '../types';

export const CYAN = '#4ff3ff';

// Each glowing shape is drawn sharply, and, with bloom on, again as a plain copy into
// the bloom layer, which a bloom filter blurs at half resolution and adds as light.
// With bloom off (software GL, the Canvas 2D fallback, or too slow), the sharp shape
// gets a soft halo of faint wide strokes instead (`halo`). No shadowBlur: see CLAUDE.md.
// Geometry is only rebuilt when its inputs change; shapes that never change shape
// (dots, handles) share one GraphicsContext each.

/** Halo layers, outermost first: extra width (× halo size) and alpha. */
const HALO: readonly (readonly [width: number, alpha: number])[] = [
  [0.8, 0.09],
  [0.3, 0.22],
];

/** Stroke a polyline through `points` (two points today: a straight string). */
function path(g: Graphics, points: readonly Vec2[]): Graphics {
  g.moveTo(points[0]!.x, points[0]!.y);
  for (let i = 1; i < points.length; i++) g.lineTo(points[i]!.x, points[i]!.y);
  return g;
}

/** Widths and alpha of a glowing line at `intensity` (0.35 at rest, up to ~1.35 just plucked). */
function lineStyle(intensity: number) {
  return {
    halo: 10 + 30 * intensity,
    alpha: 0.55 + 0.45 * Math.min(1, intensity),
    width: 3 + 6 * intensity,
  };
}

/** A coloured line with a thin bright core, and with `withHalo` faint wide strokes under it. */
export function drawGlowLine(
  g: Graphics,
  points: readonly Vec2[],
  colour: string,
  intensity: number,
  withHalo: boolean,
): void {
  const { halo, alpha, width } = lineStyle(intensity);
  g.clear();
  if (withHalo)
    for (const [w, al] of HALO) {
      path(g, points).stroke({
        width: width + w * halo,
        color: colour,
        alpha: al * alpha,
        cap: 'round',
        join: 'round',
      });
    }
  path(g, points).stroke({ width, color: colour, alpha, cap: 'round', join: 'round' });
  path(g, points).stroke({ width: 1.5, color: 0xffffff, cap: 'round', join: 'round' });
}

/**
 * The bloom layer's copy of a line: the halo and a widened coloured line, so a pluck
 * (higher intensity: wider halo, wider and brighter line) spreads the bloom too.
 */
export function drawBloomLine(
  g: Graphics,
  points: readonly Vec2[],
  colour: string,
  intensity: number,
): void {
  const { halo, alpha, width } = lineStyle(intensity);
  g.clear();
  for (const [w, al] of HALO) {
    path(g, points).stroke({
      width: width + w * halo,
      color: colour,
      alpha: al * alpha,
      cap: 'round',
      join: 'round',
    });
  }
  path(g, points).stroke({
    width: 2 * width + 4,
    color: colour,
    alpha,
    cap: 'round',
    join: 'round',
  });
}

const DOT_RADIUS = 5;
const HANDLE_RADIUS = 11;

/** A glowing fingertip dot centred on the origin, with a halo when bloom is off. */
export function dotContext(colour: string, withHalo: boolean): GraphicsContext {
  const c = new GraphicsContext();
  if (withHalo)
    for (const [w, al] of HALO)
      c.circle(0, 0, DOT_RADIUS + w * 12).fill({ color: colour, alpha: al });
  return c.circle(0, 0, DOT_RADIUS).fill({ color: colour });
}

export function bloomDotContext(colour: string): GraphicsContext {
  return new GraphicsContext().circle(0, 0, DOT_RADIUS + 4).fill({ color: colour });
}

/** A round grip at a string end, centred on the origin: dark centre, coloured glowing ring. */
export function handleContext(colour: string, withHalo: boolean): GraphicsContext {
  const c = new GraphicsContext();
  if (withHalo)
    for (const [w, al] of HALO) {
      c.circle(0, 0, HANDLE_RADIUS).stroke({ width: 3 + w * 14, color: colour, alpha: al });
    }
  return c
    .circle(0, 0, HANDLE_RADIUS)
    .fill({ color: colour, alpha: 0.35 })
    .circle(0, 0, HANDLE_RADIUS)
    .fill({ color: 0x080a0e, alpha: 0.75 })
    .stroke({ width: 3, color: colour });
}

export function bloomHandleContext(colour: string): GraphicsContext {
  return new GraphicsContext().circle(0, 0, HANDLE_RADIUS).stroke({ width: 7, color: colour });
}

type Build = (colour: string, withHalo: boolean) => GraphicsContext;

/** One GraphicsContext per (shape, colour, halo), built on first use and shared by every Graphics. */
export class ContextCache {
  private readonly cache = new Map<Build, Map<string, GraphicsContext>>();

  get(build: Build, colour: string, withHalo = false): GraphicsContext {
    let byKey = this.cache.get(build);
    if (!byKey) this.cache.set(build, (byKey = new Map()));
    const key = `${colour}|${withHalo}`;
    let c = byKey.get(key);
    if (!c) byKey.set(key, (c = build(colour, withHalo)));
    return c;
  }
}
