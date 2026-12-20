// Builders for hand-shaped landmark sets used by the gesture unit tests.
import type { DetectedHand, Finger, Point } from './types';

const FINGERS: Finger[] = ['index', 'middle', 'ring', 'pinky'];

/**
 * A right-way-up hand, wrist at (wx, wy), with the given fingers pointing up
 * and the rest curled into the palm. Landmark layout follows MediaPipe's 21 points.
 */
export function handWith(extended: Finger[], wx = 0.3, wy = 0.8): Point[] {
  const p = (x: number, y: number): Point => ({ x: wx + x, y: wy + y, z: 0 });
  const pts: Point[] = [p(0, 0)];
  // thumb (1-4): ignored by the chord logic
  pts.push(p(0.04, -0.03), p(0.07, -0.06), p(0.09, -0.09), p(0.11, -0.11));
  FINGERS.forEach((f, i) => {
    const x = -0.045 + i * 0.03;
    const mcp = p(x, -0.12);
    const pip = p(x, -0.18);
    if (extended.includes(f)) {
      pts.push(mcp, pip, p(x, -0.22), p(x, -0.26));
    } else {
      // curled: DIP and tip fold back down towards the palm
      pts.push(mcp, pip, p(x, -0.13), p(x, -0.09));
    }
  });
  return pts;
}

/** A hand whose index fingertip sits at (x, y); other points don't matter for strumming. */
export function tipAt(x: number, y: number): Point[] {
  const pts = handWith(['index'], x, y + 0.26);
  return pts;
}

export function detected(label: DetectedHand['label'], wristX: number): DetectedHand {
  return { label, landmarks: handWith([], wristX) };
}
