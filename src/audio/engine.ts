import { karplusStrong } from './karplusStrong';

const MAX_VOICES = 24;
const REVERB_SECONDS = 1.6;
const REVERB_MIX = 0.18;

/**
 * Owns the AudioContext. Voices → dry + light reverb → master (mute) →
 * analyser → speakers. Create it from a user gesture so audio may start.
 */
export class AudioEngine {
  readonly ctx = new AudioContext({ latencyHint: 'interactive' });
  private readonly bus: GainNode;
  private readonly master: GainNode;
  private readonly analyser: AnalyserNode;
  private readonly voices: AudioBufferSourceNode[] = [];
  private seed = 1;

  constructor() {
    const { ctx } = this;
    this.bus = ctx.createGain();
    this.master = ctx.createGain();
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;

    const reverb = ctx.createConvolver();
    reverb.buffer = impulse(ctx);
    const wet = ctx.createGain();
    wet.gain.value = REVERB_MIX;
    this.bus.connect(this.master);
    this.bus.connect(reverb).connect(wet).connect(this.master);
    this.master.connect(this.analyser).connect(ctx.destination);
  }

  resume(): Promise<void> {
    return this.ctx.resume();
  }

  pluck(freq: number, velocity: number): void {
    const { ctx } = this;
    const samples = karplusStrong({
      freq,
      sampleRate: ctx.sampleRate,
      velocity,
      seed: this.seed++,
    });
    const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = 0.5;
    source.connect(gain).connect(this.bus);
    source.onended = () => {
      const i = this.voices.indexOf(source);
      if (i >= 0) this.voices.splice(i, 1);
    };
    source.start();
    this.voices.push(source);
    if (this.voices.length > MAX_VOICES) this.voices[0]?.stop();
  }

  setMuted(muted: boolean): void {
    this.master.gain.setValueAtTime(muted ? 0 : 1, this.ctx.currentTime);
  }

  /** Current output peak (0..1) after the master volume. */
  peak(): number {
    const data = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(data);
    return data.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
  }
}

function impulse(ctx: BaseAudioContext): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * REVERB_SECONDS);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
  }
  return buffer;
}
