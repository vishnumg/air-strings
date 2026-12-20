import type { ChordName } from '../gestures/types';

/** 6 strings, low E → high E; fret number, or null for a string not played. */
export type Voicing = (number | null)[];

/** Standard tuning, low to high: E2 A2 D3 G3 B3 E4 (MIDI note numbers). */
export const TUNING = [40, 45, 50, 55, 59, 64] as const;

export const VOICINGS: Record<ChordName, Voicing> = {
  C: [null, 3, 2, 0, 1, 0], // x32010
  G: [3, 2, 0, 0, 0, 3], // 320003
  Am: [null, 0, 2, 2, 1, 0], // x02210
  F: [1, 3, 3, 2, 1, 1], // 133211
};

export type Note = { string: number; midi: number };

/** The notes a voicing sounds, low string first. */
export function voicingNotes(v: Voicing): Note[] {
  return v.flatMap((fret, string) =>
    fret === null ? [] : [{ string, midi: TUNING[string]! + fret }],
  );
}

export const midiToFreq = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
