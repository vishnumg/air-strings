import { diagonalOf, distance, THUMB, type HandsFrame, type Viewport } from '../types';
import { segmentCrossing } from './hitTest';
import { noteOf, type Scene, type SceneEvent } from './scene';

/** The same fingertip can't re-pluck the same string within this many ms. */
export const PLUCK_COOLDOWN_MS = 80;
/** Fingertip speed, in screen diagonals per second, that gives full velocity. */
export const FULL_VELOCITY_SPEED = 1.5;
export const MIN_VELOCITY = 0.1;

/**
 * A non-thumb fingertip of a non-pinching hand whose path since the last frame
 * crosses a placed string plucks it at the crossing point.
 */
export function detectStrums(
  scene: Scene,
  frame: HandsFrame,
  viewport: Viewport,
): { scene: Scene; events: SceneEvent[] } {
  const diagonal = diagonalOf(viewport);
  const events: SceneEvent[] = [];
  const cooldowns = { ...scene.cooldowns };
  const strings = scene.strings.map((s) => ({ ...s }));

  for (const hand of frame.hands) {
    const prev = scene.prevTips[hand.id];
    if (!prev || hand.pinching) continue;
    hand.tips.forEach((tip, finger) => {
      const from = prev[finger];
      if (finger === THUMB || !from) return;
      for (const s of strings) {
        const hit = segmentCrossing(from, tip, s.a, s.b);
        if (!hit) continue;
        const key = `${hand.id}:${finger}:${s.id}`;
        const last = cooldowns[key];
        if (last !== undefined && frame.t - last < PLUCK_COOLDOWN_MS) continue;
        cooldowns[key] = frame.t;
        const prevT = scene.lastT ?? frame.t;
        const dt = Math.max(1, frame.t - prevT) / 1000;
        const speed = distance(from, tip) / diagonal / dt;
        const velocity = Math.min(1, Math.max(MIN_VELOCITY, speed / FULL_VELOCITY_SPEED));
        const pluck = { t0: frame.t, pos: hit.along, velocity };
        s.lastPluck = pluck;
        events.push({ type: 'pluck', stringId: s.id, note: noteOf(s, viewport), pluck });
      }
    });
  }
  return { scene: { ...scene, strings, cooldowns }, events };
}
