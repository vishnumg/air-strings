import { describe, expect, it } from 'vitest';
import { VOICINGS, midiToFreq, voicingNotes } from './chords';

// Expected notes, low to high, written out from the chord shapes in standard tuning.
// MIDI: C3=48 E3=52 G3=55 C4=60 E4=64 G2=43 B2=47 D3=50 B3=59 G4=67 A2=45 A3=57 F2=41 F3=53 F4=65
describe('voicings', () => {
  it.each([
    ['C', [48, 52, 55, 60, 64]], // x32010: C E G C E
    ['G', [43, 47, 50, 55, 59, 67]], // 320003: G B D G B G
    ['Am', [45, 52, 57, 60, 64]], // x02210: A E A C E
    ['F', [41, 48, 53, 57, 60, 65]], // 133211: F C F A C F
  ] as const)('%s sounds the right notes', (chord, midis) => {
    expect(voicingNotes(VOICINGS[chord]).map((n) => n.midi)).toEqual(midis);
  });

  it('skips muted strings and keeps string numbers', () => {
    expect(voicingNotes(VOICINGS.C)[0]).toEqual({ string: 1, midi: 48 });
  });

  it('converts MIDI to frequency (A4 = 440 Hz, A2 = 110 Hz)', () => {
    expect(midiToFreq(69)).toBe(440);
    expect(midiToFreq(45)).toBeCloseTo(110);
    expect(midiToFreq(40)).toBeCloseTo(82.407, 2);
  });
});
