import type { HandsFrame, Vec2, Viewport } from '../types';

/** Where hand frames come from: the real tracker, or a test script. */
export interface HandSource {
  /**
   * Resolves once frames can flow; rejects if the source can't start.
   * `onFail` is called at most once if tracking stops after starting.
   */
  start(onFrame: (frame: HandsFrame) => void, onFail: (err: Error) => void): Promise<void>;
}

/**
 * Map a normalised landmark (0..1 of the camera image) to canvas CSS px, for a
 * video drawn with `object-fit: cover`, centred, and mirrored horizontally.
 */
export function toScreen(
  landmark: { x: number; y: number },
  video: { width: number; height: number },
  viewport: Viewport,
): Vec2 {
  const scale = Math.max(viewport.width / video.width, viewport.height / video.height);
  const offsetX = (viewport.width - video.width * scale) / 2;
  const offsetY = (viewport.height - video.height * scale) / 2;
  return {
    x: viewport.width - (landmark.x * video.width * scale + offsetX),
    y: landmark.y * video.height * scale + offsetY,
  };
}
