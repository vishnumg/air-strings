/**
 * Amplitude time constant (seconds) of a plucked string: its level falls to
 * 1/e after this long. Shared with the on-screen glow so they fade together.
 */
export const DECAY_TAU = 1.1;

export type KarplusStrongOptions = {
  freq: number;
  sampleRate: number;
  /** 0..1; louder and brighter when higher. */
  velocity: number;
  /** Seed for the noise burst, so output is reproducible. */
  seed?: number;
};

/**
 * Karplus–Strong plucked string: a noise burst circulating through a delay
 * line of one period with a two-tap averaging low-pass. The loss per period is
 * set so the amplitude decays as exp(-t / DECAY_TAU) at every pitch.
 */
export function karplusStrong({
  freq,
  sampleRate,
  velocity,
  seed = 1,
}: KarplusStrongOptions): Float32Array {
  const length = Math.ceil(sampleRate * DECAY_TAU * 5);
  const out = new Float32Array(length);
  // The averaging filter adds half a sample of delay.
  const period = Math.max(2, Math.round(sampleRate / freq - 0.5));
  const loopGain = Math.min(
    0.9999,
    Math.exp(-(period + 0.5) / (sampleRate * DECAY_TAU)) / Math.cos((Math.PI * freq) / sampleRate),
  );

  // Excitation: zero-mean noise, low-passed more for soft plucks.
  const random = mulberry32(seed);
  const brightness = 0.35 + 0.65 * velocity;
  const burst = new Float32Array(period);
  let smooth = 0;
  for (let i = 0; i < period; i++) {
    smooth += brightness * (random() * 2 - 1 - smooth);
    burst[i] = smooth;
  }
  const mean = burst.reduce((sum, v) => sum + v, 0) / period;
  let peak = 0;
  for (let i = 0; i < period; i++) {
    burst[i]! -= mean;
    peak = Math.max(peak, Math.abs(burst[i]!));
  }
  const amplitude = 0.15 + 0.85 * velocity;
  for (let i = 0; i < period; i++) out[i] = (burst[i]! / (peak || 1)) * amplitude;

  for (let n = period; n < length; n++) {
    const prev = n - period - 1 >= 0 ? out[n - period - 1]! : 0;
    out[n] = loopGain * 0.5 * (out[n - period]! + prev);
  }
  return out;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
