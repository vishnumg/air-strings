import { describe, expect, it } from 'vitest';
import { CadenceCap } from '../../bench/cadence';

/** How many of the calls at `times` (ms) the cap lets through. */
const passed = (cap: CadenceCap, times: number[]) => times.filter((t) => cap.take(t)).length;
const every = (ms: number, seconds: number, jitter = () => 0) =>
  Array.from({ length: Math.round((seconds * 1000) / ms) }, (_, i) => i * ms + jitter());

describe('CadenceCap', () => {
  it('lets 60 calls/s through at 30/s', () => {
    expect(passed(new CadenceCap(30), every(1000 / 60, 10))).toBe(300);
  });

  it('lets every frame of a jittery 30 fps camera through a 30/s cap', () => {
    // ±3 ms of jitter, deterministic.
    const jitter = (() => {
      let i = 0;
      return () => [3, -3, 1, -2, 0][i++ % 5]!;
    })();
    const frames = every(1000 / 30, 10, jitter);
    expect(passed(new CadenceCap(30), frames)).toBe(frames.length);
  });

  it('never exceeds the cap however often it is asked', () => {
    expect(passed(new CadenceCap(30), every(1, 10))).toBeLessThanOrEqual(301);
  });

  it('does not burst to catch up after a pause', () => {
    const cap = new CadenceCap(30);
    expect(cap.take(0)).toBe(true);
    expect(cap.take(5000)).toBe(true); // first call after a pause runs…
    expect(cap.take(5001)).toBe(false); // …but the next has to wait a slot
    expect(cap.take(5000 + 1000 / 30)).toBe(true);
  });
});
