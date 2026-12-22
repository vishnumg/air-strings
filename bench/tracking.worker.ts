/// <reference lib="webworker" />
// The bench's tracking worker: the app's worker (src/tracking/landmarker.worker.ts) plus a
// forced delegate, VideoFrame input, and inference timing in each reply.
import type { HandLandmarker } from '@mediapipe/tasks-vision';
import type { Delegate } from '../src/tracking/delegate';
import { webglRenderer } from '../src/tracking/delegate';
import type { Detections } from '../src/tracking/handTracker';
import { createLandmarker, messageOf, toDetections, type DelegateMode } from './landmarker';

export type BenchWorkerRequest =
  | { type: 'init'; wasmPath: string; modelPath: string; delegate: DelegateMode }
  | { type: 'frame'; image: ImageBitmap | VideoFrame; t: number };

export type BenchWorkerReply =
  | {
      type: 'ready';
      delegate: Delegate;
      renderer: string | null;
      gpuError: string | null;
    }
  | { type: 'init-error'; message: string }
  | { type: 'result'; t: number; inferenceMs: number; detections: Detections }
  /** detectForVideo threw on this frame (e.g. it rejects the input type). */
  | { type: 'frame-error'; t: number; message: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;
const reply = (message: BenchWorkerReply) => scope.postMessage(message);
let landmarker: HandLandmarker | null = null;

scope.onmessage = async ({ data }: MessageEvent<BenchWorkerRequest>) => {
  if (data.type === 'init') {
    try {
      const made = await createLandmarker(data.wasmPath, data.modelPath, data.delegate);
      landmarker = made.landmarker;
      reply({
        type: 'ready',
        delegate: made.delegate,
        renderer: webglRenderer(),
        gpuError: made.gpuError,
      });
    } catch (err) {
      reply({ type: 'init-error', message: messageOf(err) });
    }
    return;
  }

  const { image, t } = data;
  try {
    const t0 = performance.now();
    const result = landmarker!.detectForVideo(image, t);
    const inferenceMs = performance.now() - t0;
    reply({ type: 'result', t, inferenceMs, detections: toDetections(result) });
  } catch (err) {
    reply({ type: 'frame-error', t, message: messageOf(err) });
  } finally {
    image.close();
  }
};
