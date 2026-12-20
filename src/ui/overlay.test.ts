import { describe, expect, it } from 'vitest';
import { coverMap } from './overlay';

describe('coverMap', () => {
  it('maps image corners to screen when aspect ratios match', () => {
    const map = coverMap(1280, 720, 640, 360);
    expect(map({ x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
    expect(map({ x: 1, y: 1 })).toEqual({ x: 640, y: 360 });
  });

  it('crops the sides of a wide video in a tall window, keeping the centre', () => {
    // 16:9 video in a 1:1 window: video is scaled to 1000 tall, 1777.8 wide
    const map = coverMap(1600, 900, 1000, 1000);
    expect(map({ x: 0.5, y: 0.5 })).toEqual({ x: 500, y: 500 });
    expect(map({ x: 0, y: 0 }).x).toBeCloseTo(-388.9, 1);
    expect(map({ x: 0, y: 1 }).y).toBeCloseTo(1000);
  });
});
