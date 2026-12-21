import { describe, expect, it } from 'vitest';
import { emptyScene, step, type Scene, type SceneEvent } from '../../src/interaction/scene';
import { HandTracker, type Detections } from '../../src/tracking/handTracker';
import type { Hand } from '../../src/types';

// Camera image and window are both 1280×720, so screen x = 1280 - x·1280 (mirrored).
const video = { width: 1280, height: 720 };
const viewport = { width: 1280, height: 720 };

/** 21 landmarks of an open hand with its wrist at (cx, 0.8), fingers pointing up. */
function handAt(cx: number, cy = 0.8): { x: number; y: number }[] {
  return Array.from({ length: 21 }, (_, i) => {
    if (i === 0) return { x: cx, y: cy };
    const finger = Math.floor((i - 1) / 4); // 0 thumb … 4 little
    const joint = (i - 1) % 4; // 0 base … 3 tip
    return { x: cx + (finger - 2) * 0.03, y: cy - 0.1 - joint * 0.06 };
  });
}

const detections = (...hands: { at: number; label: string; y?: number }[]): Detections => ({
  landmarks: hands.map((h) => handAt(h.at, h.y)),
  handedness: hands.map((h) => [{ categoryName: h.label }]),
});

/** Screen x of the index fingertip, which sits 0.03 right of the wrist in camera space. */
const indexX = (cameraX: number) => 1280 - (cameraX - 0.03) * 1280;
const byId = (hands: Hand[]) => Object.fromEntries(hands.map((h) => [h.id, h.tips[1]!.x]));

describe('HandTracker ids', () => {
  it('keeps ids when MediaPipe swaps the order of the detections', () => {
    const tracker = new HandTracker();
    const first = byId(
      tracker.update(
        detections({ at: 0.2, label: 'Left' }, { at: 0.7, label: 'Right' }),
        video,
        viewport,
        0,
      ),
    );
    const second = byId(
      tracker.update(
        detections({ at: 0.7, label: 'Right' }, { at: 0.2, label: 'Left' }),
        video,
        viewport,
        33,
      ),
    );
    expect(second).toEqual(first);
  });

  it('keeps ids for two hands with the same label whose order swaps', () => {
    const tracker = new HandTracker();
    const frames = [
      detections({ at: 0.2, label: 'Right' }, { at: 0.7, label: 'Right' }),
      detections({ at: 0.7, label: 'Right' }, { at: 0.2, label: 'Right' }),
      detections({ at: 0.2, label: 'Right' }, { at: 0.7, label: 'Right' }),
    ];
    const results = frames.map((f, i) => byId(tracker.update(f, video, viewport, i * 33)));
    for (const r of results) {
      // Each id's fingertip stays exactly where its hand is (no smoothing towards the other hand).
      expect(Object.values(r).sort()).toEqual([indexX(0.7), indexX(0.2)].sort());
      expect(r).toEqual(results[0]);
    }
  });

  it('produces no plucks from two still hands whose detection order swaps', () => {
    const tracker = new HandTracker();
    // A vertical string at screen x=640, between the two hands.
    let scene: Scene = {
      ...emptyScene(),
      strings: [{ id: 1, a: { x: 640, y: 50 }, b: { x: 640, y: 700 }, colour: '#fff' }],
      nextId: 2,
    };
    const events: SceneEvent[] = [];
    for (let i = 0; i < 8; i++) {
      const order = i % 2 === 0 ? [0.2, 0.7] : [0.7, 0.2];
      const hands = tracker.update(
        detections(...order.map((at) => ({ at, label: 'Right' }))),
        video,
        viewport,
        i * 33,
      );
      const r = step(scene, { t: i * 33, hands }, viewport);
      scene = r.scene;
      events.push(...r.events);
    }
    expect(events.filter((e) => e.type === 'pluck')).toEqual([]);
  });

  it('gives a hand that re-enters the free id and starts its smoothing afresh', () => {
    const tracker = new HandTracker();
    const both = tracker.update(
      detections({ at: 0.2, label: 'Left' }, { at: 0.7, label: 'Right' }),
      video,
      viewport,
      0,
    );
    const idOf = (hands: Hand[], cameraX: number) =>
      hands.find((h) => h.tips[1]!.x === indexX(cameraX))?.id;
    const stayingId = idOf(both, 0.2);
    const leavingId = idOf(both, 0.7);

    // The hand at 0.7 leaves; the other keeps its id.
    const one = tracker.update(detections({ at: 0.2, label: 'Left' }), video, viewport, 33);
    expect(one.map((h) => h.id)).toEqual([stayingId]);

    // A hand appears somewhere else (0.5): it takes the free id, unsmoothed (exactly at its position).
    const back = tracker.update(
      detections({ at: 0.5, label: 'Left' }, { at: 0.2, label: 'Left' }),
      video,
      viewport,
      66,
    );
    expect(idOf(back, 0.2)).toBe(stayingId);
    expect(idOf(back, 0.5)).toBe(leavingId);
  });
});
