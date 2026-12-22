/**
 * Caps how often something runs (here: main-thread inferences) at `maxPerSecond`.
 *
 * Slots sit on a fixed grid `1000 / maxPerSecond` ms apart, and a call up to a quarter
 * slot early still takes its slot, so a 30 fps camera with a little timing jitter isn't cut to 15/s by a
 * 30/s cap. Over time no more than `maxPerSecond` calls pass. After a pause the grid
 * restarts from now instead of letting a burst through to catch up.
 */
export class CadenceCap {
  private readonly interval: number;
  private readonly slackMs: number;
  private next = -Infinity;

  constructor(maxPerSecond: number) {
    this.interval = 1000 / maxPerSecond;
    this.slackMs = this.interval / 4;
  }

  /** True (and the slot is used) if a run is allowed at `now` ms. */
  take(now: number): boolean {
    if (now < this.next - this.slackMs) return false;
    // On time or a little late: keep the grid. Later than a whole slot: restart it.
    this.next = now - this.next > this.interval ? now + this.interval : this.next + this.interval;
    return true;
  }
}
