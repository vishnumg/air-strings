import { describe, expect, it } from 'vitest';
import { fingerState, initialChordState, poseChord, stepChord } from './chordPose';
import { handWith } from './testHands';
import type { ChordState, Finger, Hand } from './types';

const chordHand = (fingers: Finger[]): Hand => ({ side: 'chord', landmarks: handWith(fingers) });

function hold(state: ChordState, fingers: Finger[] | null, frames: number): ChordState {
  for (let i = 0; i < frames; i++)
    state = stepChord(state, fingers ? chordHand(fingers) : undefined);
  return state;
}

describe('fingerState', () => {
  it('reports which fingers are extended', () => {
    expect(fingerState(handWith(['index', 'ring']))).toEqual({
      index: true,
      middle: false,
      ring: true,
      pinky: false,
    });
  });
});

describe('poseChord', () => {
  it.each([
    [['index'], 'C'],
    [['index', 'middle'], 'G'],
    [['index', 'middle', 'ring'], 'Am'],
    [['index', 'middle', 'ring', 'pinky'], 'F'],
    [[], null],
    [['pinky'], undefined],
    [['index', 'pinky'], undefined],
  ] as [Finger[], string | null | undefined][])('%j -> %s', (fingers, chord) => {
    expect(poseChord(fingerState(handWith(fingers)))).toBe(chord);
  });
});

describe('stepChord', () => {
  it.each([
    [['index'], 'C'],
    [['index', 'middle'], 'G'],
    [['index', 'middle', 'ring'], 'Am'],
    [['index', 'middle', 'ring', 'pinky'], 'F'],
  ] as [Finger[], string][])('holding %j for 4 frames selects %s', (fingers, chord) => {
    const s3 = hold(initialChordState, fingers, 3);
    expect(s3.current).toBeNull();
    expect(hold(s3, fingers, 1).current).toBe(chord);
  });

  it('a fist held for 4 frames clears the chord', () => {
    const g = hold(initialChordState, ['index', 'middle'], 4);
    expect(g.current).toBe('G');
    expect(hold(g, [], 3).current).toBe('G');
    expect(hold(g, [], 4).current).toBeNull();
  });

  it('a pose held for fewer than 4 frames keeps the previous chord', () => {
    const c = hold(initialChordState, ['index'], 4);
    let s = hold(c, ['index', 'middle'], 3);
    s = hold(s, ['index'], 1);
    s = hold(s, ['index', 'middle'], 3);
    expect(s.current).toBe('C');
  });

  it('an unknown shape or a missing hand keeps the chord and restarts the count', () => {
    const c = hold(initialChordState, ['index'], 4);
    let s = hold(c, ['pinky'], 10);
    expect(s.current).toBe('C');
    s = hold(c, null, 10);
    expect(s.current).toBe('C');
    s = hold(c, ['index', 'middle'], 2);
    s = hold(s, ['pinky'], 1);
    s = hold(s, ['index', 'middle'], 3);
    expect(s.current).toBe('C');
  });
});
