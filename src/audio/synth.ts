import { VOICINGS, midiToFreq, voicingNotes, type Voicing } from './chords';
import { renderPluck } from './karplus';

/** Delay between neighbouring strings in a strum. */
export const STRING_GAP_S = 0.012;
const NOTE_SECONDS = 2.5;

export type PlannedNote = { string: number; midi: number; when: number; gain: number };

/**
 * When and how loud each string sounds: low→high on a downstroke, high→low on
 * an upstroke, STRING_GAP_S apart, louder for faster strokes (velocity 0..1).
 */
export function planStrum(
  voicing: Voicing,
  dir: 'down' | 'up',
  velocity: number,
  now: number,
): PlannedNote[] {
  const notes = voicingNotes(voicing);
  if (dir === 'up') notes.reverse();
  const gain = 0.2 + 0.8 * Math.min(1, Math.max(0, velocity));
  return notes.map((n, i) => ({ ...n, when: now + i * STRING_GAP_S, gain }));
}

type Voice = { source: AudioBufferSourceNode; gain: GainNode };

export function createSynth(onStateChange: (state: AudioContextState) => void) {
  let ctx: AudioContext | undefined;
  let out: AudioNode;
  const buffers = new Map<number, AudioBuffer>();
  const ringing: (Voice | undefined)[] = [];

  function setup(c: AudioContext) {
    const master = c.createGain();
    master.gain.value = 0.8;
    const limiter = c.createDynamicsCompressor();
    master.connect(limiter).connect(c.destination);
    out = master;
    const midis = new Set(
      Object.values(VOICINGS).flatMap((v) => voicingNotes(v).map((n) => n.midi)),
    );
    for (const midi of midis) {
      const data = renderPluck(midiToFreq(midi), c.sampleRate, NOTE_SECONDS);
      const buf = c.createBuffer(1, data.length, c.sampleRate);
      buf.copyToChannel(data, 0);
      buffers.set(midi, buf);
    }
  }

  return {
    /** Call from a user gesture (the Start click): browsers only allow audio after one. */
    resume() {
      if (!ctx) {
        ctx = new AudioContext({ latencyHint: 'interactive' });
        ctx.addEventListener('statechange', () => onStateChange(ctx!.state));
        setup(ctx);
      }
      void ctx.resume();
    },

    strum(voicing: Voicing, dir: 'down' | 'up', velocity: number) {
      if (!ctx) return;
      for (const note of planStrum(voicing, dir, velocity, ctx.currentTime)) {
        // A string being re-struck stops ringing, as on a real guitar.
        const old = ringing[note.string];
        if (old) {
          old.gain.gain.setTargetAtTime(0, note.when, 0.008);
          old.source.stop(note.when + 0.1);
        }
        const source = ctx.createBufferSource();
        source.buffer = buffers.get(note.midi)!;
        const gain = ctx.createGain();
        gain.gain.value = note.gain;
        source.connect(gain).connect(out);
        source.start(note.when);
        const voice = { source, gain };
        ringing[note.string] = voice;
        source.addEventListener('ended', () => {
          if (ringing[note.string] === voice) ringing[note.string] = undefined;
          gain.disconnect();
        });
      }
    },
  };
}
