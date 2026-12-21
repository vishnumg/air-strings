import { distance, midpoint, type Hand, type Vec2, type Viewport } from '../types';
import { toScreen } from './handSource';
import { OneEuroFilter } from './oneEuro';
import { nextPinching } from './pinch';

/** The parts of a MediaPipe HandLandmarker result we use (structured-clone safe). */
export type Detections = {
  landmarks: { x: number; y: number }[][];
  handedness: { categoryName: string }[][];
};

const WRIST = 0;
const MIDDLE_MCP = 9;
const TIP_LANDMARKS = [4, 8, 12, 16, 20];
const PALM_LANDMARKS = [0, 5, 9, 13, 17];

type Track = {
  /** Palm centre in the previous frame (screen px, unsmoothed), for matching. */
  centre: Vec2;
  filters: Map<number, [OneEuroFilter, OneEuroFilter]>;
  pinching: boolean;
};

/** Cost of starting a new track rather than continuing an existing one. */
const NEW_TRACK_COST = 1e9;
/** Handedness only breaks ties: far smaller than any real distance in px. */
const LABEL_COST = 1e-3;

/**
 * Give each detection an id: continue the existing track whose palm centre is
 * nearest (minimum total distance over the possible assignments); a detection
 * that can't continue one takes a free id. Handedness ("Left" → 0) breaks
 * ties and picks the id of a brand-new hand.
 */
export function assignIds(
  centres: Vec2[],
  labels: (string | undefined)[],
  previous: (Vec2 | null)[],
): (0 | 1)[] {
  const options: (0 | 1)[][] =
    centres.length === 2
      ? [
          [0, 1],
          [1, 0],
        ]
      : centres.length === 1
        ? [[0], [1]]
        : [[]];
  const cost = (ids: (0 | 1)[]) =>
    ids.reduce<number>((sum, id, i) => {
      const prev = previous[id];
      const preferred = labels[i] === 'Left' ? 0 : 1;
      return (
        sum +
        (prev ? distance(prev, centres[i]!) : NEW_TRACK_COST) +
        (id === preferred ? 0 : LABEL_COST)
      );
    }, 0);
  return options.reduce((best, ids) => (cost(ids) < cost(best) ? ids : best));
}

/**
 * Turns raw detections into Hands with ids that stay with the same physical
 * hand, smoothed fingertips and pinch state. No DOM: unit-testable.
 */
export class HandTracker {
  private tracks: (Track | null)[] = [null, null];

  update(
    result: Detections,
    video: { width: number; height: number },
    viewport: Viewport,
    t: number,
  ): Hand[] {
    const detected = result.landmarks.slice(0, 2);
    const centres = detected.map((landmarks) => {
      const palm = PALM_LANDMARKS.map((i) => toScreen(landmarks[i]!, video, viewport));
      return {
        x: palm.reduce((sum, p) => sum + p.x, 0) / palm.length,
        y: palm.reduce((sum, p) => sum + p.y, 0) / palm.length,
      };
    });
    const ids = assignIds(
      centres,
      detected.map((_, i) => result.handedness[i]?.[0]?.categoryName),
      this.tracks.map((track) => track?.centre ?? null),
    );

    const seen: Hand[] = [];
    detected.forEach((landmarks, i) => {
      const id = ids[i]!;
      const track = (this.tracks[id] ??= {
        centre: centres[i]!,
        filters: new Map(),
        pinching: false,
      });
      track.centre = centres[i]!;

      const point = (index: number): Vec2 => {
        const raw = toScreen(landmarks[index]!, video, viewport);
        let filters = track.filters.get(index);
        if (!filters) {
          filters = [new OneEuroFilter(), new OneEuroFilter()];
          track.filters.set(index, filters);
        }
        return { x: filters[0].filter(raw.x, t), y: filters[1].filter(raw.y, t) };
      };
      const tips = TIP_LANDMARKS.map(point);
      const handSize = Math.max(1, distance(point(WRIST), point(MIDDLE_MCP)));
      track.pinching = nextPinching(track.pinching, distance(tips[0]!, tips[1]!) / handSize);
      seen.push({
        id,
        tips,
        pinching: track.pinching,
        pinchPoint: midpoint(tips[0]!, tips[1]!),
        handSize,
      });
    });
    // A hand that left the view starts afresh when it comes back.
    for (const id of [0, 1] as const) if (!seen.some((h) => h.id === id)) this.tracks[id] = null;
    return seen;
  }
}
