import { describe, expect, it } from 'vitest';
import { assignHands } from './handedness';
import { detected } from './testHands';

describe('assignHands', () => {
  it('with two hands, the hand on the left of the mirrored image picks chords', () => {
    const left = detected('Right', 0.2); // label deliberately wrong: position wins
    const right = detected('Left', 0.8);
    for (const order of [
      [left, right],
      [right, left],
    ]) {
      const frame = assignHands(order, 0);
      expect(frame.chord?.landmarks).toBe(left.landmarks);
      expect(frame.strum?.landmarks).toBe(right.landmarks);
    }
  });

  it('with one hand, uses the MediaPipe label', () => {
    expect(assignHands([detected('Left', 0.8)], 0).chord).toBeDefined();
    expect(assignHands([detected('Left', 0.8)], 0).strum).toBeUndefined();
    expect(assignHands([detected('Right', 0.2)], 0).strum).toBeDefined();
    expect(assignHands([detected('Right', 0.2)], 0).chord).toBeUndefined();
  });

  it('swaps roles for left-handed players', () => {
    const left = detected('Left', 0.2);
    const right = detected('Right', 0.8);
    const frame = assignHands([left, right], 0, true);
    expect(frame.chord?.landmarks).toBe(right.landmarks);
    expect(frame.strum?.landmarks).toBe(left.landmarks);
    expect(assignHands([detected('Right', 0.8)], 0, true).chord).toBeDefined();
  });

  it('with no hands, assigns nothing', () => {
    expect(assignHands([], 5)).toEqual({ t: 5 });
  });
});
