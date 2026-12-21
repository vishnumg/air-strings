import { diagonalOf, distance, type HandsFrame, type Viewport } from '../types';
import {
  MAX_STRINGS,
  MIN_STRING_FRACTION,
  STRING_COLOURS,
  type GuitarString,
  type Scene,
  type SceneEvent,
} from './scene';

/**
 * Two-hand drawing: both hands pinching → provisional string between the
 * pinch points; either hand releasing → place it (or discard it if too short).
 */
export function stepGesture(
  scene: Scene,
  frame: HandsFrame,
  viewport: Viewport,
): { scene: Scene; events: SceneEvent[] } {
  const pinching = frame.hands.filter((h) => h.pinching).sort((h, k) => h.id - k.id);
  const bothPinching = pinching.length === 2;

  if (bothPinching) {
    const [h0, h1] = pinching as [(typeof pinching)[0], (typeof pinching)[0]];
    return {
      scene: { ...scene, gesture: { kind: 'drawing', a: h0.pinchPoint, b: h1.pinchPoint } },
      events: [],
    };
  }

  if (scene.gesture.kind !== 'drawing') return { scene, events: [] };

  const { a, b } = scene.gesture;
  const idle = { ...scene, gesture: { kind: 'idle' as const } };
  if (distance(a, b) < MIN_STRING_FRACTION * diagonalOf(viewport))
    return { scene: idle, events: [] };

  const placed: GuitarString = {
    id: scene.nextId,
    a,
    b,
    colour: STRING_COLOURS[(scene.nextId - 1) % STRING_COLOURS.length]!,
  };
  const events: SceneEvent[] = [];
  let strings = [...scene.strings, placed];
  while (strings.length > MAX_STRINGS) {
    events.push({ type: 'deleted', stringId: strings[0]!.id });
    strings = strings.slice(1);
  }
  events.push({ type: 'placed', stringId: placed.id });
  return { scene: { ...idle, strings, nextId: scene.nextId + 1 }, events };
}
