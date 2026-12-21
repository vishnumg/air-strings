import type { Vec2 } from '../types';

export const CYAN = '#4ff3ff';

/** A line with a soft halo: a wide blurred stroke under a thin bright core. */
export function glowLine(
  ctx: CanvasRenderingContext2D,
  a: Vec2,
  b: Vec2,
  colour: string,
  intensity = 1,
): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.strokeStyle = colour;
  ctx.shadowColor = colour;
  ctx.shadowBlur = 10 + 30 * intensity;
  ctx.globalAlpha = 0.55 + 0.45 * Math.min(1, intensity);
  ctx.lineWidth = 3 + 6 * intensity;
  stroke(ctx, a, b);
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  stroke(ctx, a, b);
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
  ctx.shadowColor = colour;
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** A round grip at a string end: dark centre, coloured glowing ring. */
export function handle(ctx: CanvasRenderingContext2D, p: Vec2, colour: string): void {
  ctx.save();
  ctx.fillStyle = 'rgba(8, 10, 14, 0.75)';
  ctx.strokeStyle = colour;
  ctx.lineWidth = 3;
  ctx.shadowColor = colour;
  ctx.shadowBlur = 16;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function stroke(ctx: CanvasRenderingContext2D, a: Vec2, b: Vec2): void {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}
