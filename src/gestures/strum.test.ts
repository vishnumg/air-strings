import { describe, expect, it } from 'vitest';
import { COOLDOWN_MS, MIN_SPEED, V_MAX, initialStrumState, stepStrum } from './strum';
import { tipAt } from './testHands';
import type { Hand, StrumEvent, StrumState } from './types';

const hand = (x: number, y: number): Hand => ({ side: 'strum', landmarks: tipAt(x, y) });

/** Feed index-tip positions [t ms, x, y] and collect the strokes. */
function play(path: [number, number, number][], state: StrumState = initialStrumState) {
  const events: StrumEvent[] = [];
  for (const [t, x, y] of path) {
    const r = stepStrum(state, hand(x, y), t);
    state = r.state;
    if (r.event) events.push(r.event);
  }
  return { events, state };
}

describe('stepStrum', () => {
  it('a fast downward swipe across the centre line is one downstroke', () => {
    const { events } = play([
      [0, 0.75, 0.4],
      [33, 0.75, 0.5],
      [66, 0.75, 0.6],
      [100, 0.75, 0.7],
    ]);
    expect(events).toHaveLength(1);
    expect(events[0]!.dir).toBe('down');
    expect(events[0]!.t).toBe(66);
  });

  it('a fast upward swipe is one upstroke', () => {
    const { events } = play([
      [0, 0.75, 0.7],
      [33, 0.75, 0.6],
      [66, 0.75, 0.5],
      [100, 0.75, 0.4],
    ]);
    expect(events.map((e) => e.dir)).toEqual(['up']);
  });

  it('a crossing within the cooldown of the last stroke is ignored', () => {
    const { events } = play([
      [0, 0.75, 0.5],
      [33, 0.75, 0.6], // down
      [33 + COOLDOWN_MS - 20, 0.75, 0.5], // up, too soon
      [33 + COOLDOWN_MS + 20, 0.75, 0.6], // down, after cooldown
    ]);
    expect(events.map((e) => e.dir)).toEqual(['down', 'down']);
  });

  it('a crossing slower than the minimum speed is ignored', () => {
    const dy = 0.1;
    const slowDt = (dy / (MIN_SPEED * 0.9)) * 1000;
    const { events } = play([
      [0, 0.75, 0.5],
      [slowDt, 0.75, 0.6],
    ]);
    expect(events).toEqual([]);
  });

  it('a crossing outside the strum zone horizontally is ignored', () => {
    const { events } = play([
      [0, 0.3, 0.4],
      [33, 0.3, 0.7],
    ]);
    expect(events).toEqual([]);
  });

  it('needs the hand in two consecutive frames', () => {
    let state = stepStrum(initialStrumState, hand(0.75, 0.4), 0).state;
    state = stepStrum(state, undefined, 33).state;
    expect(stepStrum(state, hand(0.75, 0.7), 66).event).toBeUndefined();
  });

  it('faster swipes are louder, capped at 1', () => {
    const at = (dt: number) =>
      play([
        [0, 0.75, 0.5],
        [dt, 0.75, 0.6],
      ]).events[0]!.velocity;
    const slow = at(100); // 1 height/s
    const fast = at(40); // 2.5 heights/s
    expect(fast).toBeGreaterThan(slow);
    expect(slow).toBeCloseTo(1 / V_MAX);
    expect(at(5)).toBe(1);
  });
});
