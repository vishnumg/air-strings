/**
 * Render one plucked-string note with the Karplus–Strong algorithm: a burst of
 * noise circulating through a delay line one period long, averaged with its
 * neighbour on each pass so high harmonics die first.
 */
export function renderPluck(
  freq: number,
  sampleRate: number,
  seconds: number,
  random: () => number = Math.random,
): Float32Array<ArrayBuffer> {
  // Averaging y[n-N] with y[n-N+1] gives a loop delay of N - 0.5 samples.
  const n = Math.max(2, Math.round(sampleRate / freq + 0.5));
  const line = new Float32Array(n);
  for (let i = 0; i < n; i++) line[i] = random() * 2 - 1;
  // Soften the pluck a little and remove DC so the note doesn't thump.
  let mean = 0;
  for (let i = n - 1; i > 0; i--) {
    line[i] = 0.5 * (line[i]! + line[i - 1]!);
    mean += line[i]!;
  }
  mean = (mean + line[0]!) / n;
  for (let i = 0; i < n; i++) line[i]! -= mean;

  const decay = 0.996;
  const len = Math.round(seconds * sampleRate);
  const out = new Float32Array(len);
  const fade = Math.round(0.05 * sampleRate);
  let idx = 0;
  for (let i = 0; i < len; i++) {
    const cur = line[idx]!;
    const next = idx + 1 < n ? line[idx + 1]! : line[0]!;
    out[i] = 0.5 * cur * (i < len - fade ? 1 : (len - i) / fade);
    line[idx] = decay * 0.5 * (cur + next);
    idx = idx + 1 < n ? idx + 1 : 0;
  }
  return out;
}
