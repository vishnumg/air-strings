/** A point in canvas CSS pixels, already mirrored to match the on-screen video. */
export type Vec2 = { x: number; y: number };

export type Viewport = { width: number; height: number };

/** Fingertip order: thumb, index, middle, ring, little. */
export const THUMB = 0;
export const INDEX = 1;

/** One tracked hand. tracking/ produces a new value every inference frame. */
export type Hand = {
  id: 0 | 1;
  tips: Vec2[];
  pinching: boolean;
  pinchPoint: Vec2;
  handSize: number;
};

/** `t` is in milliseconds (performance.now() time base). */
export type HandsFrame = { t: number; hands: Hand[] };

export const diagonalOf = (v: Viewport): number => Math.hypot(v.width, v.height);
export const distance = (p: Vec2, q: Vec2): number => Math.hypot(p.x - q.x, p.y - q.y);
export const midpoint = (p: Vec2, q: Vec2): Vec2 => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
