import { describe, expect, it } from 'vitest';
import { nextPinching } from '../../src/tracking/pinch';

describe('pinch hysteresis (criterion 7)', () => {
  it('starts only below 0.25', () => {
    expect(nextPinching(false, 0.24)).toBe(true);
    expect(nextPinching(false, 0.26)).toBe(false);
    expect(nextPinching(false, 0.3)).toBe(false);
  });

  it('ends only above 0.35', () => {
    expect(nextPinching(true, 0.3)).toBe(true);
    expect(nextPinching(true, 0.35)).toBe(true);
    expect(nextPinching(true, 0.36)).toBe(false);
  });

  it('does not flicker for a ratio wobbling around one threshold', () => {
    let pinching = false;
    const states = [0.2, 0.27, 0.23, 0.33, 0.29, 0.34].map(
      (r) => (pinching = nextPinching(pinching, r)),
    );
    expect(states.every(Boolean)).toBe(true);
  });
});
