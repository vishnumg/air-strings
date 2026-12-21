import { DECAY_TAU } from '../audio/karplusStrong';
import type { Pluck } from '../interaction/scene';

/** Glow boost after a pluck (0..1), fading at the same rate as the sound. */
export function pulse(pluck: Pluck | undefined, tMs: number): number {
  if (!pluck || tMs < pluck.t0) return 0;
  return pluck.velocity * Math.exp(-(tMs - pluck.t0) / 1000 / DECAY_TAU);
}
