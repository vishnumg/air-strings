export type Note = { midi: number; name: string; freq: number };
export type Scale = { name: string; pitchClasses: number[] };

export const C_MAJOR_PENTATONIC: Scale = {
  name: 'C major pentatonic',
  pitchClasses: [0, 2, 4, 7, 9],
};

/** Longest strings (≥ this fraction of the screen diagonal) play LOW_MIDI. */
export const LONG_FRACTION = 0.8;
/** Shortest strings (≤ this fraction of the screen diagonal) play HIGH_MIDI. */
export const SHORT_FRACTION = 0.2;
export const LOW_MIDI = 48; // C3
export const HIGH_MIDI = 72; // C5

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const midiToFreq = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);
export const freqToMidi = (freq: number): number => 69 + 12 * Math.log2(freq / 440);
export const noteName = (midi: number): string => `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;

export function noteFromMidi(midi: number): Note {
  return { midi, name: noteName(midi), freq: midiToFreq(midi) };
}

/**
 * The note a string of length `len` plays on a screen with diagonal `diagonal`.
 * Frequency is inversely proportional to length between SHORT_FRACTION and
 * LONG_FRACTION of the diagonal (clamped outside), then snapped to the nearest
 * note of `scale`.
 */
export function noteForLength(len: number, diagonal: number, scale: Scale): Note {
  const fraction = Math.min(LONG_FRACTION, Math.max(SHORT_FRACTION, len / diagonal));
  const freq = (midiToFreq(LOW_MIDI) * LONG_FRACTION) / fraction;
  const exact = freqToMidi(freq);
  let best = LOW_MIDI;
  for (let midi = LOW_MIDI; midi <= HIGH_MIDI; midi++) {
    if (!scale.pitchClasses.includes(midi % 12)) continue;
    if (Math.abs(midi - exact) < Math.abs(best - exact)) best = midi;
  }
  return noteFromMidi(best);
}
