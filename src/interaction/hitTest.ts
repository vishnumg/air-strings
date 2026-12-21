import type { Vec2 } from '../types';

/**
 * Where segment p1→p2 crosses segment a→b, as fractions along each:
 * `along` is 0 at a and 1 at b; `path` is 0 at p1 and 1 at p2.
 * Returns null when they don't cross (or are parallel).
 */
export function segmentCrossing(
  p1: Vec2,
  p2: Vec2,
  a: Vec2,
  b: Vec2,
): { along: number; path: number } | null {
  const rx = p2.x - p1.x;
  const ry = p2.y - p1.y;
  const sx = b.x - a.x;
  const sy = b.y - a.y;
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < 1e-9) return null;
  const qx = a.x - p1.x;
  const qy = a.y - p1.y;
  const path = (qx * sy - qy * sx) / denom;
  const along = (qx * ry - qy * rx) / denom;
  if (path < 0 || path > 1 || along < 0 || along > 1) return null;
  return { along, path };
}
