import { describe, expect, it } from 'vitest';
import {
  clearStrings,
  emptyScene,
  noteOf,
  removeLast,
  step,
  STRING_COLOURS,
  type Scene,
  type SceneEvent,
} from '../../src/interaction/scene';
import type { HandsFrame } from '../../src/types';
import { hand, pointing, viewport } from './helpers';

function run(scene: Scene, frames: HandsFrame[]) {
  const events: SceneEvent[] = [];
  for (const frame of frames) {
    const r = step(scene, frame, viewport);
    scene = r.scene;
    events.push(...r.events);
  }
  return { scene, events };
}

/** Pinch with both hands at a and b, then release the right hand. */
function draw(scene: Scene, a: { x: number; y: number }, b: { x: number; y: number }, t = 0) {
  return run(scene, [
    { t, hands: [hand(0, a, true), hand(1, b, true)] },
    { t: t + 16, hands: [hand(0, a, true), hand(1, b, false)] },
  ]);
}

describe('drawing strings (criteria 8–11)', () => {
  it('shows a provisional string between the pinch points while both hands pinch', () => {
    const { scene } = run(emptyScene(), [
      { t: 0, hands: [hand(0, { x: 100, y: 300 }, true), hand(1, { x: 700, y: 300 }, true)] },
    ]);
    expect(scene.gesture).toEqual({
      kind: 'drawing',
      a: { x: 100, y: 300 },
      b: { x: 700, y: 300 },
    });
    expect(scene.strings).toHaveLength(0);
  });

  it('does nothing while only one hand pinches', () => {
    const { scene } = run(emptyScene(), [
      { t: 0, hands: [hand(0, { x: 100, y: 300 }, true), hand(1, { x: 700, y: 300 }, false)] },
    ]);
    expect(scene.gesture.kind).toBe('idle');
  });

  it('places the string when either hand releases, in the first colour', () => {
    const { scene, events } = draw(emptyScene(), { x: 100, y: 300 }, { x: 600, y: 300 });
    expect(scene.gesture.kind).toBe('idle');
    expect(scene.strings).toHaveLength(1);
    expect(scene.strings[0]).toMatchObject({
      a: { x: 100, y: 300 },
      b: { x: 600, y: 300 },
      colour: STRING_COLOURS[0],
    });
    expect(events).toEqual([{ type: 'placed', stringId: scene.strings[0]!.id }]);
    // 500px on a 1250px diagonal = 0.4 → an octave above C3.
    expect(noteOf(scene.strings[0]!, viewport).name).toBe('C4');
  });

  it('places the string when a hand disappears mid-draw', () => {
    const { scene } = run(emptyScene(), [
      { t: 0, hands: [hand(0, { x: 100, y: 300 }, true), hand(1, { x: 600, y: 300 }, true)] },
      { t: 16, hands: [hand(0, { x: 100, y: 300 }, true)] },
    ]);
    expect(scene.strings).toHaveLength(1);
  });

  it('follows the hands while drawing and places at the last position', () => {
    const { scene } = run(emptyScene(), [
      { t: 0, hands: [hand(0, { x: 100, y: 300 }, true), hand(1, { x: 300, y: 300 }, true)] },
      { t: 16, hands: [hand(0, { x: 100, y: 300 }, true), hand(1, { x: 900, y: 300 }, true)] },
      { t: 32, hands: [hand(0, { x: 100, y: 300 }, false), hand(1, { x: 900, y: 300 }, true)] },
    ]);
    expect(scene.strings[0]?.b).toEqual({ x: 900, y: 300 });
  });

  it('discards strings shorter than 8% of the diagonal (criterion 10)', () => {
    // 8% of 1250 = 100px.
    expect(draw(emptyScene(), { x: 100, y: 300 }, { x: 199, y: 300 }).scene.strings).toHaveLength(
      0,
    );
    expect(draw(emptyScene(), { x: 100, y: 300 }, { x: 201, y: 300 }).scene.strings).toHaveLength(
      1,
    );
  });

  it('cycles colours and removes the oldest when a 9th string is placed (criterion 11)', () => {
    let scene = emptyScene();
    const all: SceneEvent[] = [];
    for (let i = 0; i < 9; i++) {
      const r = draw(scene, { x: 100, y: 50 + i * 70 }, { x: 600, y: 50 + i * 70 }, i * 100);
      scene = r.scene;
      all.push(...r.events);
    }
    expect(scene.strings).toHaveLength(8);
    expect(scene.strings.map((s) => s.id)).toEqual([2, 3, 4, 5, 6, 7, 8, 9]);
    expect(scene.strings.map((s) => s.colour)).toEqual(
      [1, 2, 3, 4, 0, 1, 2, 3].map((i) => STRING_COLOURS[i]),
    );
    expect(all.filter((e) => e.type === 'deleted')).toEqual([{ type: 'deleted', stringId: 1 }]);
  });
});

describe('strumming (criteria 16–17)', () => {
  // One string from (100,300) to (600,300): 500px → C4.
  // Hands leave the view after placing it, so the next frame has no previous fingertips.
  const withString = () =>
    run(draw(emptyScene(), { x: 100, y: 300 }, { x: 600, y: 300 }, -1000).scene, [
      { t: -500, hands: [] },
    ]).scene;
  const plucks = (events: SceneEvent[]) => events.filter((e) => e.type === 'pluck');

  it('plucks a string when an index fingertip swipes across it, at the crossing point', () => {
    const { events, scene } = run(withString(), [
      { t: 0, hands: [pointing(0, { x: 225, y: 250 })] },
      { t: 33, hands: [pointing(0, { x: 225, y: 350 })] },
    ]);
    const [pluck] = plucks(events);
    expect(pluck).toMatchObject({
      type: 'pluck',
      stringId: scene.strings[0]!.id,
      note: { name: 'C4' },
    });
    expect(pluck?.type === 'pluck' && pluck.pluck.pos).toBeCloseTo(0.25);
    expect(scene.strings[0]?.lastPluck?.t0).toBe(33);
  });

  it('plucks louder for a faster swipe', () => {
    const velocityFor = (dt: number) => {
      const { events } = run(withString(), [
        { t: 0, hands: [pointing(0, { x: 300, y: 280 })] },
        { t: dt, hands: [pointing(0, { x: 300, y: 320 })] },
      ]);
      const p = plucks(events)[0];
      return p?.type === 'pluck' ? p.pluck.velocity : NaN;
    };
    expect(velocityFor(16)).toBeGreaterThan(velocityFor(200));
  });

  it('does not pluck when the fingertip stays on one side', () => {
    const { events } = run(withString(), [
      { t: 0, hands: [pointing(0, { x: 300, y: 200 })] },
      { t: 33, hands: [pointing(0, { x: 300, y: 290 })] },
    ]);
    expect(plucks(events)).toHaveLength(0);
  });

  it('ignores thumbs', () => {
    const away = { x: -500, y: -500 };
    const thumbOnly = (y: number) => ({
      id: 0 as const,
      tips: [{ x: 300, y }, away, away, away, away],
      pinching: false,
      pinchPoint: away,
      handSize: 100,
    });
    const { events } = run(withString(), [
      { t: 0, hands: [thumbOnly(250)] },
      { t: 33, hands: [thumbOnly(350)] },
    ]);
    expect(plucks(events)).toHaveLength(0);
  });

  it('ignores a pinching hand', () => {
    const { events } = run(withString(), [
      { t: 0, hands: [hand(0, { x: 300, y: 250 }, true)] },
      { t: 33, hands: [hand(0, { x: 300, y: 350 }, true)] },
    ]);
    expect(plucks(events)).toHaveLength(0);
  });

  it('lets each of index, middle, ring and little fingers pluck', () => {
    const fan = (y: number) => ({
      id: 1 as const,
      tips: [0, 1, 2, 3, 4].map((i) => ({ x: 150 + i * 80, y })),
      pinching: false,
      pinchPoint: { x: 0, y: 0 },
      handSize: 100,
    });
    const { events } = run(withString(), [
      { t: 0, hands: [fan(250)] },
      { t: 33, hands: [fan(350)] },
    ]);
    expect(plucks(events)).toHaveLength(4);
  });

  it('does not re-pluck with the same fingertip within 80 ms (criterion 17)', () => {
    const at = (t: number, y: number) => ({ t, hands: [pointing(0, { x: 300, y })] });
    const quick = run(withString(), [at(0, 250), at(20, 350), at(40, 250), at(79, 350)]);
    expect(plucks(quick.events)).toHaveLength(1);
    const slow = run(withString(), [at(0, 250), at(20, 350), at(60, 250), at(100, 350)]);
    expect(plucks(slow.events)).toHaveLength(2);
  });

  it('a hand that just appeared does not pluck (no previous position)', () => {
    const { events } = run(withString(), [{ t: 0, hands: [pointing(0, { x: 300, y: 350 })] }]);
    expect(plucks(events)).toHaveLength(0);
  });
});

describe('removing strings', () => {
  const three = () => {
    let scene = emptyScene();
    for (const y of [150, 300, 450]) scene = draw(scene, { x: 100, y }, { x: 700, y }).scene;
    return scene;
  };

  it('undo removes the string placed last, then the one before', () => {
    const scene = three();
    const [first, second, third] = scene.strings.map((s) => s.id);
    const once = removeLast(scene);
    expect(once.scene.strings.map((s) => s.id)).toEqual([first, second]);
    expect(once.events).toEqual([{ type: 'deleted', stringId: third }]);
    const twice = removeLast(once.scene);
    expect(twice.scene.strings.map((s) => s.id)).toEqual([first]);
    expect(twice.events).toEqual([{ type: 'deleted', stringId: second }]);
  });

  it('undo goes by placement order after the oldest was evicted', () => {
    let scene = emptyScene();
    for (let i = 0; i < 9; i++)
      scene = draw(scene, { x: 100, y: 50 + i * 70 }, { x: 700, y: 50 + i * 70 }).scene;
    expect(scene.strings[0]!.id).toBe(2);
    expect(removeLast(scene).events).toEqual([{ type: 'deleted', stringId: 9 }]);
  });

  it('clear removes every string, with a deleted event for each', () => {
    const scene = three();
    const { scene: cleared, events } = clearStrings(scene);
    expect(cleared.strings).toEqual([]);
    expect(events).toEqual(scene.strings.map((s) => ({ type: 'deleted', stringId: s.id })));
  });

  it('undo and clear do nothing when no strings are placed', () => {
    const scene = emptyScene();
    expect(removeLast(scene)).toEqual({ scene, events: [] });
    expect(clearStrings(scene)).toEqual({ scene, events: [] });
  });

  it('a string being drawn carries on and is placed after undo or clear', () => {
    for (const remove of [removeLast, clearStrings]) {
      const a = { x: 100, y: 600 };
      const b = { x: 700, y: 600 };
      let { scene } = run(three(), [{ t: 100, hands: [hand(0, a, true), hand(1, b, true)] }]);
      scene = remove(scene).scene;
      expect(scene.gesture).toEqual({ kind: 'drawing', a, b });
      const placed = run(scene, [{ t: 116, hands: [hand(0, a, true), hand(1, b, false)] }]);
      expect(placed.scene.strings.at(-1)).toMatchObject({ a, b });
    }
  });

  it('a removed string can no longer be plucked', () => {
    // Hands leave the view after placing, so the swipe starts with no previous fingertips.
    const placed = draw(emptyScene(), { x: 100, y: 300 }, { x: 700, y: 300 }).scene;
    const scene = run(placed, [{ t: 50, hands: [] }]).scene;
    const swipe = (s: Scene) =>
      run(s, [
        { t: 100, hands: [pointing(0, { x: 300, y: 250 })] },
        { t: 133, hands: [pointing(0, { x: 300, y: 350 })] },
      ]).events.filter((e) => e.type === 'pluck');
    expect(swipe(scene)).toHaveLength(1);
    expect(swipe(removeLast(scene).scene)).toHaveLength(0);
    expect(swipe(clearStrings(scene).scene)).toHaveLength(0);
  });

  it('the next string after undo keeps cycling colours (ids are not reused)', () => {
    const undone = removeLast(three()).scene;
    const next = draw(undone, { x: 100, y: 600 }, { x: 700, y: 600 }).scene.strings.at(-1)!;
    expect(next.id).toBe(4);
    expect(next.colour).toBe(STRING_COLOURS[3]);
  });
});
