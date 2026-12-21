/// <reference lib="webworker" />
// Runs MediaPipe HandLandmarker off the main thread, so inference never
// blocks drawing. Protocol: see WorkerRequest / WorkerReply.
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { preferredDelegate, webglRenderer, type Delegate } from './delegate';
import type { Detections } from './handTracker';

export type WorkerRequest =
  | { type: 'init'; wasmPath: string; modelPath: string; delegate: Delegate | null }
  | { type: 'frame'; bitmap: ImageBitmap; t: number }
  /** Test hook: make the next frame fail as if inference threw. */
  | { type: 'fail-next-frame' };

export type WorkerReply =
  | { type: 'ready'; delegate: Delegate; renderer: string | null }
  | { type: 'error'; message: string }
  | { type: 'result'; t: number; detections: Detections };

const scope = self as unknown as DedicatedWorkerGlobalScope;
const reply = (message: WorkerReply) => scope.postMessage(message);
const errorReply = (err: unknown): WorkerReply => ({
  type: 'error',
  message: err instanceof Error ? err.message : String(err),
});
// Anything that escapes a handler still reaches the page as an error reply.
scope.addEventListener('unhandledrejection', (e) => reply(errorReply(e.reason)));
let landmarker: HandLandmarker | null = null;
let failNextFrame = false;

scope.onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  if (data.type === 'init') {
    try {
      // `true`: the ES-module flavour of the WASM loader, which works in a module worker.
      const fileset = await FilesetResolver.forVisionTasks(data.wasmPath, true);
      const create = (delegate: Delegate) =>
        HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: data.modelPath, delegate },
          runningMode: 'VIDEO',
          numHands: 2,
        });
      const renderer = webglRenderer();
      let delegate = preferredDelegate(renderer, data.delegate);
      landmarker =
        delegate === 'GPU'
          ? await create('GPU').catch(() => create((delegate = 'CPU')))
          : await create('CPU');
      reply({ type: 'ready', delegate, renderer });
    } catch (err) {
      reply(errorReply(err));
    }
    return;
  }
  if (data.type === 'fail-next-frame') {
    failNextFrame = true;
    return;
  }

  const { bitmap, t } = data;
  try {
    if (failNextFrame) throw new Error('Simulated tracking failure (test hook)');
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
  } catch (err) {
    reply(errorReply(err));
  } finally {
    bitmap.close();
  }
};
