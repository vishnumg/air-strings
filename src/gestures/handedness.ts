import type { DetectedHand, FrameHands, Hand } from './types';

/**
 * Decide which detected hand picks chords and which strums.
 *
 * The chord hand is the player's left (right when `leftHanded`). With two hands
 * we trust position, which is steadier than MediaPipe's label: the hand whose
 * wrist is further left in the mirrored image is the player's left hand. With
 * one hand we fall back to MediaPipe's label.
 */
export function assignHands(detected: DetectedHand[], t: number, leftHanded = false): FrameHands {
  const chordLabel = leftHanded ? 'Right' : 'Left';
  const frame: FrameHands = { t };
  const [a, b] = detected;
  if (!a) return frame;

  if (b) {
    const [leftmost, rightmost] = a.landmarks[0]!.x <= b.landmarks[0]!.x ? [a, b] : [b, a];
    const [chord, strum] = leftHanded ? [rightmost, leftmost] : [leftmost, rightmost];
    frame.chord = asHand(chord, 'chord');
    frame.strum = asHand(strum, 'strum');
    return frame;
  }

  if (a.label === chordLabel) frame.chord = asHand(a, 'chord');
  else frame.strum = asHand(a, 'strum');
  return frame;
}

function asHand(h: DetectedHand, side: Hand['side']): Hand {
  return { landmarks: h.landmarks, side };
}
