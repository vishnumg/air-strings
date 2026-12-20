import { LM, type Hand, type StrumEvent, type StrumState } from './types';

/** The strum zone, in mirrored image coordinates (0..1). */
export const ZONE = { left: 0.5, right: 1, top: 0.45, bottom: 0.65, centre: 0.55 } as const;
/** Slowest fingertip speed that counts as a strum, in image heights per second. */
export const MIN_SPEED = 0.4;
/** Speed that gives full volume, in image heights per second. */
export const V_MAX = 3;
/** Minimum time between strokes. */
export const COOLDOWN_MS = 120;

export const initialStrumState: StrumState = { prevY: null, prevT: 0, lastFireT: -Infinity };

/** Advance strum detection by one video frame; `t` is in ms. */
export function stepStrum(
  state: StrumState,
  hand: Hand | undefined,
  t: number,
): { state: StrumState; event?: StrumEvent } {
  if (!hand) return { state: { ...state, prevY: null } };
  const tip = hand.landmarks[LM.indexTip]!;
  const next: StrumState = { ...state, prevY: tip.y, prevT: t };
  if (state.prevY === null || t <= state.prevT) return { state: next };

  const dy = tip.y - state.prevY;
  const crossed = state.prevY < ZONE.centre !== tip.y < ZONE.centre;
  const inside = tip.x >= ZONE.left && tip.x <= ZONE.right;
  const speed = Math.abs(dy) / ((t - state.prevT) / 1000);
  if (!crossed || !inside || speed < MIN_SPEED || t - state.lastFireT < COOLDOWN_MS)
    return { state: next };

  return {
    state: { ...next, lastFireT: t },
    event: { t, dir: dy > 0 ? 'down' : 'up', velocity: Math.min(1, speed / V_MAX) },
  };
}
