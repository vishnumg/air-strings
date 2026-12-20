// The only module that talks to MediaPipe. Everything it loads is served from
// our own origin (see scripts/copy-wasm.mjs and scripts/fetch-model.mjs).
import { HandLandmarker, type WasmFileset } from '@mediapipe/tasks-vision';
import type { DetectedHand } from './gestures/types';

const BASE = import.meta.env.BASE_URL;

const FILESET: WasmFileset = {
  wasmLoaderPath: `${BASE}mediapipe/vision_wasm_internal.js`,
  wasmBinaryPath: `${BASE}mediapipe/vision_wasm_internal.wasm`,
};

export type Tracker = {
  /** Detect hands in the current video frame. `t` is a monotonic time in ms. */
  detect(video: HTMLVideoElement, t: number): DetectedHand[];
};

export class ModelLoadError extends Error {}

export async function createTracker(): Promise<Tracker> {
  const make = (delegate: 'GPU' | 'CPU') =>
    HandLandmarker.createFromOptions(FILESET, {
      baseOptions: { modelAssetPath: `${BASE}models/hand_landmarker.task`, delegate },
      runningMode: 'VIDEO',
      numHands: 2,
    });

  let landmarker: HandLandmarker;
  try {
    landmarker = await make('GPU');
  } catch (gpuError) {
    console.warn('GPU delegate unavailable, falling back to CPU', gpuError);
    try {
      landmarker = await make('CPU');
    } catch (e) {
      throw new ModelLoadError('Could not load the hand tracking model', { cause: e });
    }
  }

  return {
    detect(video, t) {
      const result = landmarker.detectForVideo(video, t);
      return result.landmarks.map((lms, i) => ({
        // The camera image is shown mirrored, so mirror x to match what the player sees.
        landmarks: lms.map(({ x, y, z }) => ({ x: 1 - x, y, z })),
        label: result.handedness[i]?.[0]?.categoryName === 'Left' ? 'Left' : 'Right',
      }));
    },
  };
}
