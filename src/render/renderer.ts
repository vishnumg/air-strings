import { noteOf, type Scene } from '../interaction/scene';
import { midpoint, type HandsFrame, type Viewport } from '../types';
import { pulse } from './envelope';
import { CYAN, glowDot, glowLine, handle } from './glow';
import { pill } from './labels';

/** Draws one frame from the latest scene and hands. Owns no state. */
export function render(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  hands: HandsFrame | null,
  viewport: Viewport,
  tMs: number,
): void {
  ctx.clearRect(0, 0, viewport.width, viewport.height);

  for (const s of scene.strings) {
    glowLine(ctx, s.a, s.b, s.colour, 0.35 + pulse(s.lastPluck, tMs));
    handle(ctx, s.a, s.colour);
    handle(ctx, s.b, s.colour);
    pill(ctx, midpoint(s.a, s.b), noteOf(s, viewport).name, s.colour);
  }

  if (scene.gesture.kind === 'drawing') {
    const { a, b } = scene.gesture;
    glowLine(ctx, a, b, CYAN, 1);
    handle(ctx, a, CYAN);
    handle(ctx, b, CYAN);
    pill(ctx, midpoint(a, b), `${noteOf({ a, b }, viewport).name} · new string`, CYAN);
  }

  for (const hand of hands?.hands ?? []) {
    for (const tip of hand.tips) glowDot(ctx, tip, 5, CYAN);
  }
}
