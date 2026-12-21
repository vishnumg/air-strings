import type { Hand, Vec2 } from '../../src/types';

export const viewport = { width: 1000, height: 750 }; // diagonal 1250

/** A hand whose five fingertips all sit at `at` (spread horizontally by 1px). */
export function hand(id: 0 | 1, at: Vec2, pinching = false): Hand {
  const tips = [0, 1, 2, 3, 4].map((i) => ({ x: at.x + i, y: at.y }));
  return { id, tips, pinching, pinchPoint: at, handSize: 100 };
}

/** A hand with only its index fingertip at `at`; other tips far away. */
export function pointing(id: 0 | 1, at: Vec2): Hand {
  const away = { x: -500, y: -500 };
  return {
    id,
    tips: [away, at, away, away, away],
    pinching: false,
    pinchPoint: away,
    handSize: 100,
  };
}
