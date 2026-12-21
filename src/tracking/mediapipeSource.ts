import type { HandsFrame, Viewport } from '../types';
import type { Delegate } from './delegate';
import type { HandSource } from './handSource';
import { HandTracker } from './handTracker';
import type { WorkerReply, WorkerRequest } from './landmarker.worker';

/**
 * Hand tracking on the live camera. Inference runs in a Web Worker; this side
 * sends it one ImageBitmap per new video frame, dropping frames while an
 * inference is in flight, and turns results into Hands.
 */
export class MediaPipeSource implements HandSource {
  private readonly tracker = new HandTracker();
  /** Which MediaPipe delegate the worker runs, once started. */
  delegate: Delegate | null = null;
  private worker: Worker | null = null;

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly viewport: () => Viewport,
    /** Force a delegate instead of choosing by WebGL renderer (`?delegate=`). */
    private readonly delegateOverride: Delegate | null = null,
  ) {}

  async start(onFrame: (frame: HandsFrame) => void, onFail: (err: Error) => void): Promise<void> {
    const worker = new Worker(new URL('./landmarker.worker.ts', import.meta.url), {
      type: 'module',
    });
    this.worker = worker;
    const send = (message: WorkerRequest, transfer: Transferable[] = []) =>
      worker.postMessage(message, transfer);
    // The worker's own URL is under assets/, so give it absolute asset URLs.
    const asset = (path: string) =>
      new URL(`${import.meta.env.BASE_URL}${path}`, document.baseURI).href;

    await new Promise<void>((resolve, reject) => {
      worker.onerror = (e) => reject(new Error(`Tracking worker failed: ${e.message}`));
      worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
        if (data.type === 'ready') {
          this.delegate = data.delegate;
          resolve();
        } else if (data.type === 'error') reject(new Error(data.message));
      };
      send({
        type: 'init',
        wasmPath: asset('mediapipe/wasm'),
        modelPath: asset('models/hand_landmarker.task'),
        delegate: this.delegateOverride,
      });
    }).catch((err: unknown) => {
      worker.terminate();
      throw err;
    });

    let busy = false;
    let stopped = false;
    // After start-up, any worker failure ends tracking for good: stop sending
    // frames and tell the page, rather than waiting forever on a reply.
    const fail = (message: string) => {
      if (stopped) return;
      stopped = true;
      busy = false;
      worker.terminate();
      this.worker = null;
      onFail(new Error(message));
    };
    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if (data.type === 'error') return fail(data.message);
      if (data.type !== 'result' || stopped) return;
      busy = false;
      const video = { width: this.video.videoWidth, height: this.video.videoHeight };
      const hands = this.tracker.update(data.detections, video, this.viewport(), data.t);
      onFrame({ t: data.t, hands });
    };
    worker.onerror = (e) => {
      e.preventDefault();
      fail(e.message || 'Tracking worker error');
    };
    worker.onmessageerror = () => fail('Tracking worker sent an unreadable message');

    let lastVideoTime = -1;
    const tick = async () => {
      if (stopped) return;
      schedule();
      const { video } = this;
      if (busy || video.readyState < 2 || video.currentTime === lastVideoTime) return;
      busy = true;
      lastVideoTime = video.currentTime;
      const t = performance.now();
      try {
        const bitmap = await createImageBitmap(video);
        if (stopped) return bitmap.close();
        send({ type: 'frame', bitmap, t }, [bitmap]);
      } catch (err) {
        busy = false;
        console.warn('Could not capture a camera frame', err);
      }
    };
    const schedule = () =>
      'requestVideoFrameCallback' in this.video
        ? this.video.requestVideoFrameCallback(() => void tick())
        : requestAnimationFrame(() => void tick());
    schedule();
  }

  /** Test hook: make the worker's next inference throw. */
  failNextFrame(): void {
    this.worker?.postMessage({ type: 'fail-next-frame' } satisfies WorkerRequest);
  }
}
