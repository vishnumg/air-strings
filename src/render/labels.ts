import type { Vec2 } from '../types';

const FONT = '600 15px system-ui, -apple-system, "Segoe UI", sans-serif';

/** A pill-shaped label centred above `at`. */
export function pill(ctx: CanvasRenderingContext2D, at: Vec2, text: string, colour: string): void {
  ctx.save();
  ctx.font = FONT;
  const width = ctx.measureText(text).width + 22;
  const height = 26;
  const x = at.x - width / 2;
  const y = at.y - 30 - height;
  ctx.strokeStyle = colour;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, height / 2);
  // A faint wide outline for the glow (no shadowBlur: see glow.ts).
  ctx.globalAlpha = 0.2;
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(8, 10, 14, 0.72)';
  ctx.lineWidth = 1.5;
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, at.x, y + height / 2 + 1);
  ctx.restore();
}
