import type { Vec2 } from '../types';

export const CYAN = '#4ff3ff';

// No shadowBlur here: on a long line it blurs the line's whole bounding box,
// close to the full screen at 2× device pixels, every frame, for every string.
// Glow is faked with a few wide, faint strokes under the shape, which cost
// about as much as the shape itself.

/** Halo layers, outermost first: extra width (× halo size) and alpha. */
const HALO: readonly (readonly [width: number, alpha: number])[] = [
  [0.8, 0.09],
  [0.3, 0.22],
];

/** A line with a soft halo: faint wide strokes under a coloured line and a thin bright core. */
export function glowLine(
  ctx: CanvasRenderingContext2D,
  a: Vec2,
  b: Vec2,
  colour: string,
  intensity = 1,
): void {
  const halo = 10 + 30 * intensity;
  const alpha = 0.55 + 0.45 * Math.min(1, intensity);
  const width = 3 + 6 * intensity;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.strokeStyle = colour;
  path(ctx, a, b);
  for (const [w, al] of HALO) {
    ctx.globalAlpha = al * alpha;
    ctx.lineWidth = width + w * halo;
    ctx.stroke();
  }
  ctx.globalAlpha = alpha;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

export function glowDot(
  ctx: CanvasRenderingContext2D,
  p: Vec2,
  radius: number,
  colour: string,
): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = colour;
  for (const [w, al] of HALO) {
    ctx.globalAlpha = al;
    circle(ctx, p, radius + w * 12);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  circle(ctx, p, radius);
  ctx.fill();
  ctx.restore();
}

/** A round grip at a string end: dark centre, coloured glowing ring. */
export function handle(ctx: CanvasRenderingContext2D, p: Vec2, colour: string): void {
  ctx.save();
  ctx.strokeStyle = colour;
  circle(ctx, p, 11);
  for (const [w, al] of HALO) {
    ctx.globalAlpha = al;
    ctx.lineWidth = 3 + w * 14;
    ctx.stroke();
  }
  // The old shadow showed through the translucent centre; keep that tint.
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(8, 10, 14, 0.75)';
  ctx.lineWidth = 3;
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function path(ctx: CanvasRenderingContext2D, a: Vec2, b: Vec2): void {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
}

function circle(ctx: CanvasRenderingContext2D, p: Vec2, r: number): void {
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
}
