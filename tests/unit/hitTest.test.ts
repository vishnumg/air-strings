import { describe, expect, it } from 'vitest';
import { segmentCrossing } from '../../src/interaction/hitTest';

const a = { x: 0, y: 100 };
const b = { x: 400, y: 100 };

describe('segmentCrossing', () => {
  it('finds where a downward swipe crosses a horizontal string', () => {
    const hit = segmentCrossing({ x: 100, y: 50 }, { x: 100, y: 150 }, a, b);
    expect(hit?.along).toBeCloseTo(0.25);
    expect(hit?.path).toBeCloseTo(0.5);
  });

  it('is null when the swipe stops short of the string', () => {
    expect(segmentCrossing({ x: 100, y: 50 }, { x: 100, y: 90 }, a, b)).toBeNull();
  });

  it('is null when the swipe passes beyond the end of the string', () => {
    expect(segmentCrossing({ x: 450, y: 50 }, { x: 450, y: 150 }, a, b)).toBeNull();
  });

  it('is null for a swipe parallel to the string', () => {
    expect(segmentCrossing({ x: 0, y: 100 }, { x: 50, y: 100 }, a, b)).toBeNull();
  });
});
