import type { HandsFrame, Viewport } from '../types';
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
  delegate: 'GPU' | 'CPU' | null = null;

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly viewport: () => Viewport,
  ) {}

  async start(onFrame: (frame: HandsFrame) => void): Promise<void> {
    const worker = new Worker(new URL('./landmarker.worker.ts', import.meta.url), {
      type: 'module',
    });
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
      });
    }).catch((err: unknown) => {
      worker.terminate();
      throw err;
    });

    let busy = false;
    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if (data.type !== 'result') return;
      busy = false;
      const video = { width: this.video.videoWidth, height: this.video.videoHeight };
      const hands = this.tracker.update(data.detections, video, this.viewport(), data.t);
      onFrame({ t: data.t, hands });
    };
    worker.onerror = (e) => console.error('Tracking worker error', e.message);

    let lastVideoTime = -1;
    const tick = async () => {
      schedule();
      const { video } = this;
      if (busy || video.readyState < 2 || video.currentTime === lastVideoTime) return;
      busy = true;
      lastVideoTime = video.currentTime;
      const t = performance.now();
      try {
        const bitmap = await createImageBitmap(video);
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
}
