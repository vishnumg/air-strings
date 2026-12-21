import { describe, expect, it } from 'vitest';
import { DECAY_TAU, karplusStrong } from '../../src/audio/karplusStrong';

const sampleRate = 48000;

/** Fundamental via autocorrelation, searching 60–1200 Hz, with parabolic refinement. */
function pitchOf(signal: Float32Array, rate: number): number {
  const frame = signal.subarray(Math.floor(rate * 0.1), Math.floor(rate * 0.1) + 4096);
  const minLag = Math.floor(rate / 1200);
  const maxLag = Math.ceil(rate / 60);
  const ac = (lag: number) => {
    let sum = 0;
    for (let i = 0; i + lag < frame.length; i++) sum += frame[i]! * frame[i + lag]!;
    return sum;
  };
  let bestLag = minLag;
  let best = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const v = ac(lag);
    if (v > best) {
      best = v;
      bestLag = lag;
    }
  }
  const [l, c, r] = [ac(bestLag - 1), ac(bestLag), ac(bestLag + 1)];
  const shift = (l - r) / (2 * (l - 2 * c + r));
  return rate / (bestLag + shift);
}

const rms = (s: Float32Array, fromSec: number, toSec: number) => {
  const part = s.subarray(Math.floor(fromSec * sampleRate), Math.floor(toSec * sampleRate));
  return Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length);
};

describe('Karplus–Strong (criterion 18)', () => {
  it.each([130.81, 196, 261.63, 392, 523.25])('sounds at %f Hz within ±1%', (freq) => {
    const out = karplusStrong({ freq, sampleRate, velocity: 0.8 });
    expect(Math.abs(pitchOf(out, sampleRate) / freq - 1)).toBeLessThan(0.01);
  });

  it('is also in tune at 44.1 kHz', () => {
    const out = karplusStrong({ freq: 523.25, sampleRate: 44100, velocity: 0.8 });
    expect(Math.abs(pitchOf(out, 44100) / 523.25 - 1)).toBeLessThan(0.01);
  });

  it('decays by about 1/e every DECAY_TAU seconds once the upper harmonics have died away', () => {
    const out = karplusStrong({ freq: 261.63, sampleRate, velocity: 0.8 });
    const ratio = rms(out, 2, 2.1) / rms(out, 1, 1.1);
    expect(ratio).toBeGreaterThan(Math.exp(-1 / DECAY_TAU) * 0.7);
    expect(ratio).toBeLessThan(Math.exp(-1 / DECAY_TAU) * 1.3);
    expect(rms(out, 0, 0.1)).toBeGreaterThan(rms(out, 2, 2.1));
  });

  it('is louder for higher velocity', () => {
    const soft = karplusStrong({ freq: 261.63, sampleRate, velocity: 0.2 });
    const hard = karplusStrong({ freq: 261.63, sampleRate, velocity: 1 });
    expect(rms(hard, 0, 0.5)).toBeGreaterThan(rms(soft, 0, 0.5) * 1.5);
  });

  it('stays within [-1, 1]', () => {
    const out = karplusStrong({ freq: 130.81, sampleRate, velocity: 1 });
    expect(out.every((v) => Math.abs(v) <= 1)).toBe(true);
  });
});
