// Creating HandLandmarker the same way on the main thread and in the bench worker.
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { Delegate } from '../src/tracking/delegate';
import type { Detections } from '../src/tracking/handTracker';

/** GPU or CPU only, or `auto`: GPU first, CPU if GPU fails to start. */
export type DelegateMode = Delegate | 'auto';

/** Same options as the app (src/tracking/landmarker.worker.ts). */
export async function createLandmarker(
  wasmPath: string,
  modelPath: string,
  mode: DelegateMode,
): Promise<{ landmarker: HandLandmarker; delegate: Delegate; gpuError: string | null }> {
  // A module worker needs the ES-module flavour of the WASM loader (as in the app); the
  // main thread loads it with a classic <script>, so it needs the classic flavour.
  const inWorker = typeof document === 'undefined';
  const fileset = await FilesetResolver.forVisionTasks(wasmPath, inWorker);
  const create = (delegate: Delegate) =>
    HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: modelPath, delegate },
      runningMode: 'VIDEO',
      numHands: 2,
    });
  if (mode !== 'auto') return { landmarker: await create(mode), delegate: mode, gpuError: null };
  try {
    return { landmarker: await create('GPU'), delegate: 'GPU', gpuError: null };
  } catch (err) {
    return { landmarker: await create('CPU'), delegate: 'CPU', gpuError: messageOf(err) };
  }
}

/** Only what HandTracker needs, so worker replies stay small. */
export const toDetections = (result: Detections): Detections => ({
  landmarks: result.landmarks.map((hand) => hand.map(({ x, y }) => ({ x, y }))),
  handedness: result.handedness.map((cats) => cats.map(({ categoryName }) => ({ categoryName }))),
});

export const messageOf = (err: unknown): string =>
  err instanceof Error ? err.message : String(err);
