import {
  LM,
  type ChordName,
  type ChordState,
  type FingerState,
  type Hand,
  type Point,
} from './types';

/** Frames a new pose must hold before it takes effect (~130 ms at 30 fps). */
export const STABLE_FRAMES = 4;

/** A finger is extended when its tip is this much further from the wrist than its middle joint. */
const EXTENDED_RATIO = 1.3;

/** Chord poses, in the order shown to the player. Thumb is ignored. */
export const POSES: { chord: ChordName; fingers: string }[] = [
  { chord: 'C', fingers: 'Index finger' },
  { chord: 'G', fingers: 'Index + middle' },
  { chord: 'Am', fingers: 'Index + middle + ring' },
  { chord: 'F', fingers: 'All four fingers' },
];

export const initialChordState: ChordState = { current: null, candidate: null, stableFrames: 0 };

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function fingerState(landmarks: Point[]): FingerState {
  const wrist = landmarks[LM.wrist]!;
  const extended = (pip: number, tip: number) =>
    dist(wrist, landmarks[tip]!) > EXTENDED_RATIO * dist(wrist, landmarks[pip]!);
  return {
    index: extended(LM.indexPip, LM.indexTip),
    middle: extended(LM.middlePip, LM.middleTip),
    ring: extended(LM.ringPip, LM.ringTip),
    pinky: extended(LM.pinkyPip, LM.pinkyTip),
  };
}

/** The chord a finger pose asks for: a chord, null for a fist, undefined for any other shape. */
export function poseChord(f: FingerState): ChordName | null | undefined {
  const key = `${+f.index}${+f.middle}${+f.ring}${+f.pinky}`;
  switch (key) {
    case '1000':
      return 'C';
    case '1100':
      return 'G';
    case '1110':
      return 'Am';
    case '1111':
      return 'F';
    case '0000':
      return null;
    default:
      return undefined;
  }
}

/** Advance the chord selection by one video frame. */
export function stepChord(state: ChordState, hand: Hand | undefined): ChordState {
  const asked = hand ? poseChord(fingerState(hand.landmarks)) : undefined;
  const target = asked === undefined ? state.current : asked;
  if (target === state.current)
    return { current: state.current, candidate: target, stableFrames: 0 };
  const stableFrames = target === state.candidate ? state.stableFrames + 1 : 1;
  if (stableFrames >= STABLE_FRAMES) return { current: target, candidate: target, stableFrames: 0 };
  return { current: state.current, candidate: target, stableFrames };
}
