import { C_MAJOR_PENTATONIC, noteForLength, type Note } from '../music/notes';
import { diagonalOf, distance, type HandsFrame, type Vec2, type Viewport } from '../types';
import { stepGesture } from './gestures';
import { detectStrums } from './strum';

export type Pluck = { t0: number; pos: number; velocity: number };
export type GuitarString = { id: number; a: Vec2; b: Vec2; colour: string; lastPluck?: Pluck };
export type Gesture = { kind: 'idle' } | { kind: 'drawing'; a: Vec2; b: Vec2 };

export type Scene = {
  strings: GuitarString[];
  gesture: Gesture;
  /** Fingertips from the previous frame, indexed by hand id (null if absent). */
  prevTips: (Vec2[] | null)[];
  /** Last pluck time per "hand:finger:string", for the per-finger cooldown. */
  cooldowns: Record<string, number>;
  /** Time of the previous frame (ms), for fingertip speed. */
  lastT: number | null;
  nextId: number;
};

export type SceneEvent =
  | { type: 'pluck'; stringId: number; note: Note; pluck: Pluck }
  | { type: 'placed' | 'deleted'; stringId: number };

export const MAX_STRINGS = 8;
export const MIN_STRING_FRACTION = 0.08;
export const STRING_COLOURS = ['#ffb02e', '#b57bff', '#4dff88', '#ff5fa2', '#4d9dff'];

export const emptyScene = (): Scene => ({
  strings: [],
  gesture: { kind: 'idle' },
  prevTips: [null, null],
  cooldowns: {},
  lastT: null,
  nextId: 1,
});

export function noteOf(s: { a: Vec2; b: Vec2 }, viewport: Viewport): Note {
  return noteForLength(distance(s.a, s.b), diagonalOf(viewport), C_MAJOR_PENTATONIC);
}

/**
 * Advance the scene by one tracking frame. Pure: returns a new scene and the
 * events (plucks, placed/deleted strings) that audio and UI react to.
 */
export function step(
  scene: Scene,
  frame: HandsFrame,
  viewport: Viewport,
): { scene: Scene; events: SceneEvent[] } {
  const strummed = detectStrums(scene, frame, viewport);
  const gestured = stepGesture(strummed.scene, frame, viewport);
  const prevTips: (Vec2[] | null)[] = [null, null];
  for (const hand of frame.hands) prevTips[hand.id] = hand.tips;
  return {
    scene: { ...gestured.scene, prevTips, lastT: frame.t },
    events: [...strummed.events, ...gestured.events],
  };
}

/**
 * Undo: remove the most recently placed string, so repeated calls go back in
 * placement order. Only `strings` changes, so a string being drawn carries on.
 */
export function removeLast(scene: Scene): { scene: Scene; events: SceneEvent[] } {
  const last = scene.strings.at(-1);
  if (!last) return { scene, events: [] };
  return {
    scene: { ...scene, strings: scene.strings.slice(0, -1) },
    events: [{ type: 'deleted', stringId: last.id }],
  };
}

/** Remove every placed string; a string being drawn carries on. */
export function clearStrings(scene: Scene): { scene: Scene; events: SceneEvent[] } {
  if (scene.strings.length === 0) return { scene, events: [] };
  return {
    scene: { ...scene, strings: [] },
    events: scene.strings.map((s) => ({ type: 'deleted', stringId: s.id })),
  };
}
