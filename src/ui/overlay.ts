import type { FrameHands, Hand, Point } from '../gestures/types';

/** Bones between MediaPipe's 21 hand landmarks. */
const BONES: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
]; // prettier-ignore

const COLOURS: Record<Hand['side'], string> = { chord: '#4fd1c5', strum: '#f6ad55' };

export type ScreenMap = (p: { x: number; y: number }) => { x: number; y: number };

/**
 * Map normalised image coordinates to screen pixels for a video of size vw×vh
 * shown with `object-fit: cover` in a box of size w×h.
 */
export function coverMap(vw: number, vh: number, w: number, h: number): ScreenMap {
  const scale = Math.max(w / vw, h / vh);
  const dw = vw * scale;
  const dh = vh * scale;
  const ox = (w - dw) / 2;
  const oy = (h - dh) / 2;
  return (p) => ({ x: ox + p.x * dw, y: oy + p.y * dh });
}

export function createOverlay(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;

  return {
    draw(hands: FrameHands, map: ScreenMap) {
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      for (const hand of [hands.chord, hands.strum]) if (hand) drawHand(ctx, hand, map);
    },
  };
}

function drawHand(ctx: CanvasRenderingContext2D, hand: Hand, map: ScreenMap) {
  const pts = hand.landmarks.map((p: Point) => map(p));
  ctx.strokeStyle = COLOURS[hand.side];
  ctx.fillStyle = COLOURS[hand.side];
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (const [a, b] of BONES) {
    const pa = pts[a];
    const pb = pts[b];
    if (!pa || !pb) continue;
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
  }
  ctx.stroke();
  for (const p of pts) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}
