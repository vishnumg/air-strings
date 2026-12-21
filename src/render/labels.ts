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
  ctx.fillStyle = 'rgba(8, 10, 14, 0.72)';
  ctx.strokeStyle = colour;
  ctx.lineWidth = 1.5;
  ctx.shadowColor = colour;
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, height / 2);
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, at.x, y + height / 2 + 1);
  ctx.restore();
}
