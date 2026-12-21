/** A pinch starts when thumb–index distance / hand size drops below this. */
export const PINCH_START = 0.25;
/** …and ends only when it rises above this (hysteresis stops flicker). */
export const PINCH_END = 0.35;

export function nextPinching(wasPinching: boolean, ratio: number): boolean {
  return wasPinching ? ratio <= PINCH_END : ratio < PINCH_START;
}
