import { describe, expect, it } from 'vitest';
import { VOICINGS } from './chords';
import { STRING_GAP_S, planStrum } from './synth';

describe('planStrum', () => {
  it('a downstroke plays the voicing low string to high, 12 ms apart', () => {
    const plan = planStrum(VOICINGS.G, 'down', 0.5, 10);
    expect(STRING_GAP_S).toBe(0.012);
    expect(plan.map((n) => n.string)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(plan.map((n) => n.midi)).toEqual([43, 47, 50, 55, 59, 67]);
    plan.forEach((n, i) => expect(n.when).toBeCloseTo(10 + i * 0.012, 9));
  });

  it('an upstroke plays high string to low', () => {
    const plan = planStrum(VOICINGS.C, 'up', 0.5, 0);
    expect(plan.map((n) => n.string)).toEqual([5, 4, 3, 2, 1]); // low E muted
    expect(plan[0]!.when).toBe(0);
    expect(plan[4]!.when).toBeCloseTo(4 * 0.012, 9);
  });

  it('faster strokes are louder', () => {
    const gain = (v: number) => planStrum(VOICINGS.Am, 'down', v, 0)[0]!.gain;
    expect(gain(1)).toBeGreaterThan(gain(0.5));
    expect(gain(0.5)).toBeGreaterThan(gain(0));
    expect(gain(0)).toBeGreaterThan(0);
    expect(gain(1)).toBeLessThanOrEqual(1);
  });
});
