// The tracking architectures the bench compares. Internal to the dev-only bench page
// (bench/tracking.html); nothing in src/ imports this, so it never ships.
//
//   main-video        main thread, detectForVideo(<video>, now) on each new video frame
//                     (requestVideoFrameCallback), capped at 30 inferences/s.
//   worker-bitmap     the app today (src/tracking/mediapipeSource.ts): each new frame is
//                     copied with createImageBitmap(video) and transferred to a worker;
//                     frames are dropped while an inference is in flight.
//   worker-videoframe as worker-bitmap, but sends `new VideoFrame(video)`, which is
//                     GPU-backed where supported, so there is no CPU copy on the main thread.
import type { HandLandmarker } from '@mediapipe/tasks-vision';
import type { Delegate } from '../src/tracking/delegate';
import { webglRenderer } from '../src/tracking/delegate';
import type { Detections } from '../src/tracking/handTracker';
import { CadenceCap } from './cadence';
import { createLandmarker, messageOf, toDetections, type DelegateMode } from './landmarker';
import type { BenchWorkerReply, BenchWorkerRequest } from './tracking.worker';

export const VARIANTS = ['main-video', 'worker-bitmap', 'worker-videoframe'] as const;
export type Variant = (typeof VARIANTS)[number];

/** Inferences per second at most, for main-video (the smooth reference app's cap). */
export const MAIN_THREAD_CAP = 30;

/** One inference result. Times are performance.now() ms. */
export type Sample = {
  /** When the camera frame was captured (or presented, if the browser gives no capture time). */
  frameTime: number;
  frameClock: FrameClock;
  /** When the result was back on the main thread. */
  resultTime: number;
  /** Time inside detectForVideo. */
  inferenceMs: number;
  /** Main-thread time to wrap the frame for the worker (createImageBitmap / new VideoFrame). */
  wrapMs: number | null;
  hands: number;
};

export type TrackingOptions = {
  video: HTMLVideoElement;
  delegate: DelegateMode;
  wasmPath: string;
  modelPath: string;
  onResult: (detections: Detections, sample: Sample) => void;
  /** A per-frame failure; tracking carries on. */
  onError: (message: string) => void;
};

export type Tracking = {
  /** The delegate actually running. */
  delegate: Delegate;
  /** WebGL renderer where inference runs (main page or worker). */
  renderer: string | null;
  /** Why GPU didn't start, when `auto` fell back to CPU. */
  gpuError: string | null;
  stop: () => void;
};

/** Starts `variant`; resolves once the model is loaded. Rejects if it can't start. */
export function startTracking(variant: Variant, opts: TrackingOptions): Promise<Tracking> {
  return variant === 'main-video' ? startMainVideo(opts) : startWorker(variant, opts);
}

type FrameMeta = { captureTime?: number; presentationTime: number };
export type FrameClock = 'captureTime' | 'presentationTime';
/** The camera frame's capture time if the browser reports it, else when it was presented. */
const frameTimeOf = (meta: FrameMeta): { frameTime: number; frameClock: FrameClock } =>
  meta.captureTime !== undefined
    ? { frameTime: meta.captureTime, frameClock: 'captureTime' }
    : { frameTime: meta.presentationTime, frameClock: 'presentationTime' };

async function startMainVideo(opts: TrackingOptions): Promise<Tracking> {
  const { video } = opts;
  const made = await createLandmarker(opts.wasmPath, opts.modelPath, opts.delegate);
  const landmarker: HandLandmarker = made.landmarker;
  const cap = new CadenceCap(MAIN_THREAD_CAP);
  let stopped = false;
  const onFrame = (now: number, meta: FrameMeta) => {
    if (stopped) return;
    video.requestVideoFrameCallback(onFrame);
    if (!cap.take(now)) return;
    const t0 = performance.now();
    try {
      const result = landmarker.detectForVideo(video, t0);
      const resultTime = performance.now();
      opts.onResult(toDetections(result), {
        ...frameTimeOf(meta),
        resultTime,
        inferenceMs: resultTime - t0,
        wrapMs: null,
        hands: result.landmarks.length,
      });
    } catch (err) {
      opts.onError(messageOf(err));
    }
  };
  video.requestVideoFrameCallback(onFrame);
  return {
    delegate: made.delegate,
    renderer: webglRenderer(),
    gpuError: made.gpuError,
    stop: () => {
      stopped = true;
      landmarker.close();
    },
  };
}

async function startWorker(variant: Variant, opts: TrackingOptions): Promise<Tracking> {
  const { video } = opts;
  const worker = new Worker(new URL('./tracking.worker.ts', import.meta.url), { type: 'module' });
  const send = (message: BenchWorkerRequest, transfer: Transferable[] = []) =>
    worker.postMessage(message, transfer);

  const ready = await new Promise<Extract<BenchWorkerReply, { type: 'ready' }>>(
    (resolve, reject) => {
      worker.onerror = (e) => reject(new Error(`Worker failed: ${e.message}`));
      worker.onmessage = ({ data }: MessageEvent<BenchWorkerReply>) => {
        if (data.type === 'ready') resolve(data);
        else if (data.type === 'init-error') reject(new Error(data.message));
      };
      send({
        type: 'init',
        wasmPath: opts.wasmPath,
        modelPath: opts.modelPath,
        delegate: opts.delegate,
      });
    },
  ).catch((err: unknown) => {
    worker.terminate();
    throw err;
  });

  // Same loop as MediaPipeSource: one frame in flight at most, new video frames only.
  let busy = false;
  let stopped = false;
  let lastVideoTime = -1;
  const pending = new Map<number, { frameTime: number; frameClock: FrameClock; wrapMs: number }>();
  worker.onmessage = ({ data }: MessageEvent<BenchWorkerReply>) => {
    if (stopped || (data.type !== 'result' && data.type !== 'frame-error')) return;
    busy = false;
    const sent = pending.get(data.t);
    pending.delete(data.t);
    if (data.type === 'frame-error') return opts.onError(data.message);
    opts.onResult(data.detections, {
      frameTime: sent?.frameTime ?? data.t,
      frameClock: sent?.frameClock ?? 'presentationTime',
      resultTime: performance.now(),
      inferenceMs: data.inferenceMs,
      wrapMs: sent?.wrapMs ?? null,
      hands: data.detections.landmarks.length,
    });
  };
  worker.onerror = (e) => {
    e.preventDefault();
    opts.onError(`Worker error: ${e.message}`);
  };
  worker.onmessageerror = () => opts.onError('Worker sent an unreadable message');

  const onFrame = async (_now: number, meta: FrameMeta) => {
    if (stopped) return;
    video.requestVideoFrameCallback((now, m) => void onFrame(now, m));
    if (busy || video.readyState < 2 || video.currentTime === lastVideoTime) return;
    busy = true;
    lastVideoTime = video.currentTime;
    const t = performance.now();
    try {
      const image =
        variant === 'worker-videoframe' ? new VideoFrame(video) : await createImageBitmap(video);
      if (stopped) return image.close();
      pending.set(t, { ...frameTimeOf(meta), wrapMs: performance.now() - t });
      send({ type: 'frame', image, t }, [image]);
    } catch (err) {
      busy = false;
      opts.onError(`Could not capture a camera frame: ${messageOf(err)}`);
    }
  };
  video.requestVideoFrameCallback((now, m) => void onFrame(now, m));

  return {
    delegate: ready.delegate,
    renderer: ready.renderer,
    gpuError: ready.gpuError,
    stop: () => {
      stopped = true;
      worker.terminate();
    },
  };
}
