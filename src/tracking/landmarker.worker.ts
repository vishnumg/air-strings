/// <reference lib="webworker" />
// Runs MediaPipe HandLandmarker off the main thread, so inference never
// blocks drawing. Protocol: see WorkerRequest / WorkerReply.
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { preferredDelegate, webglRenderer } from './delegate';
import type { Detections } from './handTracker';

export type WorkerRequest =
  | { type: 'init'; wasmPath: string; modelPath: string }
  | { type: 'frame'; bitmap: ImageBitmap; t: number };

export type WorkerReply =
  | { type: 'ready'; delegate: 'GPU' | 'CPU'; renderer: string | null }
  | { type: 'error'; message: string }
  | { type: 'result'; t: number; detections: Detections };

const scope = self as unknown as DedicatedWorkerGlobalScope;
const reply = (message: WorkerReply) => scope.postMessage(message);
let landmarker: HandLandmarker | null = null;

scope.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  if (data.type === 'init') {
    try {
      // `true`: the ES-module flavour of the WASM loader, which works in a module worker.
      const fileset = await FilesetResolver.forVisionTasks(data.wasmPath, true);
      const create = (delegate: 'GPU' | 'CPU') =>
        HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: data.modelPath, delegate },
          runningMode: 'VIDEO',
          numHands: 2,
        });
      const renderer = webglRenderer();
      let delegate = preferredDelegate(renderer);
      landmarker =
        delegate === 'GPU'
          ? await create('GPU').catch(() => create((delegate = 'CPU')))
          : await create('CPU');
      reply({ type: 'ready', delegate, renderer });
    } catch (err) {
      reply({ type: 'error', message: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  const { bitmap, t } = data;
  try {
    const result = landmarker!.detectForVideo(bitmap, t);
    reply({
      type: 'result',
      t,
      detections: {
        landmarks: result.landmarks.map((hand) => hand.map(({ x, y }) => ({ x, y }))),
        handedness: result.handedness.map((cats) =>
          cats.map(({ categoryName }) => ({ categoryName })),
        ),
      },
    });
  } finally {
    bitmap.close();
  }
};
