import { midpoint, type HandsFrame, type Vec2 } from '../types';
import type { HandSource } from './handSource';

export type ScriptedHand = { id: 0 | 1; tips: Vec2[]; pinching?: boolean; pinchPoint?: Vec2 };
export type ScriptedFrame = { t?: number; hands: ScriptedHand[] };

/**
 * Hand frames pushed by a script (enabled with `?hands=scripted`), in canvas
 * CSS px, so end-to-end tests can play the app without a real hand.
 */
export class ScriptedSource implements HandSource {
  private onFrame: ((frame: HandsFrame) => void) | null = null;

  // Scripted input can't fail, so it never calls onFail.
  async start(onFrame: (frame: HandsFrame) => void): Promise<void> {
    this.onFrame = onFrame;
  }

  push(frame: ScriptedFrame): void {
    this.onFrame?.({
      t: frame.t ?? performance.now(),
      hands: frame.hands.map((h) => ({
        id: h.id,
        tips: h.tips,
        pinching: h.pinching ?? false,
        pinchPoint: h.pinchPoint ?? midpoint(h.tips[0]!, h.tips[1]!),
        handSize: 100,
      })),
    });
  }
}
