import { describe, expect, it } from 'vitest';
import { renderPluck } from './karplus';

/** Seeded RNG so renders are repeatable. */
function rng(seed: number) {
  return () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

/** Fundamental frequency by autocorrelation with parabolic peak interpolation. */
function pitchOf(x: Float32Array, sr: number): number {
  const start = Math.round(0.1 * sr);
  const size = Math.round(0.2 * sr);
  const minLag = Math.floor(sr / 1000);
  const maxLag = Math.ceil(sr / 60);
  const ac = (lag: number) => {
    let s = 0;
    for (let i = start; i < start + size; i++) s += x[i]! * x[i + lag]!;
    return s;
  };
  // First lag where the correlation reaches 90% of its best: the fundamental, not a multiple.
  const values: number[] = [];
  for (let lag = 0; lag <= maxLag + 1; lag++) values.push(lag < minLag ? 0 : ac(lag));
  const best = Math.max(...values);
  let lag = minLag;
  while (!(values[lag]! > 0.9 * best && values[lag]! >= values[lag + 1]!)) lag++;
  const [a, b, c] = [values[lag - 1]!, values[lag]!, values[lag + 1]!];
  return sr / (lag + (0.5 * (a - c)) / (a - 2 * b + c));
}

describe('renderPluck', () => {
  it.each([
    [82.41, 44100], // E2, lowest open string
    [110, 48000], // A2
    [196, 44100], // G3
    [329.63, 48000], // E4
    [392, 44100], // G4, highest note in the voicings
  ])('%f Hz at %i Hz sample rate is within 1%%', (freq, sr) => {
    const note = renderPluck(freq, sr, 0.5, rng(1));
    expect(Math.abs(pitchOf(note, sr) / freq - 1)).toBeLessThan(0.01);
  });

  it('renders the requested length, decays, and stays in range', () => {
    const sr = 48000;
    const note = renderPluck(196, sr, 2.5, rng(2));
    expect(note.length).toBe(2.5 * sr);
    const peak = (from: number, to: number) =>
      note.subarray(from * sr, to * sr).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    expect(peak(0, 2.5)).toBeLessThanOrEqual(1);
    expect(peak(0, 0.1)).toBeGreaterThan(0.1);
    expect(peak(2, 2.4)).toBeLessThan(peak(0, 0.1) / 4);
    expect(note[note.length - 1]).toBeCloseTo(0, 3);
  });
});
