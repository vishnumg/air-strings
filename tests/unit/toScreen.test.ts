import { describe, expect, it } from 'vitest';
import { toScreen } from '../../src/tracking/handSource';

describe('toScreen: camera landmark → mirrored, cover-fitted screen point', () => {
  it('mirrors horizontally: the camera image’s left edge is the screen’s right edge', () => {
    const video = { width: 1280, height: 720 };
    const viewport = { width: 1280, height: 720 };
    expect(toScreen({ x: 0, y: 0 }, video, viewport)).toEqual({ x: 1280, y: 0 });
    expect(toScreen({ x: 1, y: 1 }, video, viewport)).toEqual({ x: 0, y: 720 });
    expect(toScreen({ x: 0.25, y: 0.5 }, video, viewport)).toEqual({ x: 960, y: 360 });
  });

  it('crops the sides when the window is narrower than the camera (object-fit: cover)', () => {
    // 1280×720 video in a 720×720 window: scaled ×1, 280px cropped each side.
    const p = toScreen(
      { x: 0.5, y: 0.5 },
      { width: 1280, height: 720 },
      { width: 720, height: 720 },
    );
    expect(p).toEqual({ x: 360, y: 360 });
    const edge = toScreen(
      { x: 280 / 1280, y: 0 },
      { width: 1280, height: 720 },
      { width: 720, height: 720 },
    );
    expect(edge.x).toBeCloseTo(720);
  });

  it('scales up and crops top and bottom when the window is wider than the camera', () => {
    // 640×480 in 1280×720: scale 2, image 1280×960, 120px cropped top and bottom.
    const p = toScreen(
      { x: 0, y: 120 / 960 },
      { width: 640, height: 480 },
      { width: 1280, height: 720 },
    );
    expect(p.x).toBeCloseTo(1280);
    expect(p.y).toBeCloseTo(0);
  });
});
