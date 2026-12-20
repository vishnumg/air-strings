/** A landmark in normalised, mirrored image space: x 0 = left edge of what the player sees. */
export type Point = { x: number; y: number; z: number };

/** A hand as the tracker reports it, before we decide which job it does. */
export type DetectedHand = {
  landmarks: Point[];
  /** The player's physical hand, as MediaPipe classifies it. */
  label: 'Left' | 'Right';
};

export type Hand = { landmarks: Point[]; side: 'chord' | 'strum' };
export type FrameHands = { t: number; chord?: Hand; strum?: Hand };

export type Finger = 'index' | 'middle' | 'ring' | 'pinky';
export type FingerState = Record<Finger, boolean>;

export type ChordName = 'C' | 'G' | 'Am' | 'F';
export type ChordState = {
  current: ChordName | null;
  candidate: ChordName | null;
  stableFrames: number;
};

export type StrumState = { prevY: number | null; prevT: number; lastFireT: number };
export type StrumEvent = { t: number; dir: 'down' | 'up'; velocity: number };

/** MediaPipe hand landmark indices. */
export const LM = {
  wrist: 0,
  indexPip: 6,
  indexTip: 8,
  middlePip: 10,
  middleTip: 12,
  ringPip: 14,
  ringTip: 16,
  pinkyPip: 18,
  pinkyTip: 20,
} as const;
