import { describe, expect, it } from 'vitest';
import { C_MAJOR_PENTATONIC, noteForLength } from '../../src/music/notes';

const diag = 1000;
const note = (fraction: number) => noteForLength(fraction * diag, diag, C_MAJOR_PENTATONIC);

describe('noteForLength (criterion 12)', () => {
  it('plays C3 at 80% of the diagonal and anything longer', () => {
    expect(note(0.8)).toMatchObject({ name: 'C3', midi: 48 });
    expect(note(1.2).name).toBe('C3');
    expect(note(0.8).freq).toBeCloseTo(130.81, 1);
  });

  it('plays C5 at 20% of the diagonal and anything shorter', () => {
    expect(note(0.2)).toMatchObject({ name: 'C5', midi: 72 });
    expect(note(0.05).name).toBe('C5');
    expect(note(0.2).freq).toBeCloseTo(523.25, 1);
  });

  it('is inversely proportional to length in between: half the length, an octave up', () => {
    expect(note(0.4).name).toBe('C4');
  });

  it('snaps to the nearest C major pentatonic note', () => {
    // 0.8 * C3 / f: 0.8 * 130.81 / 0.5 = 209.3 Hz, between G#3 (207.7) and A3 (220).
    // G#3 is not in the scale; the nearest scale note is A3.
    expect(note(0.5).name).toBe('A3');
    for (let f = 0.2; f <= 0.8; f += 0.01) {
      expect(['C', 'D', 'E', 'G', 'A']).toContain(note(f).name.replace(/\d/, ''));
    }
  });

  it('gets lower (or stays) as the string gets longer', () => {
    let last = Infinity;
    for (let f = 0.1; f <= 0.9; f += 0.01) {
      const midi = note(f).midi;
      expect(midi).toBeLessThanOrEqual(last);
      last = midi;
    }
  });
});
