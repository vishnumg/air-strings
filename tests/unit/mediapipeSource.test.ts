import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MediaPipeSource } from '../../src/tracking/mediapipeSource';
import type { WorkerReply, WorkerRequest } from '../../src/tracking/landmarker.worker';

/** Stands in for the tracking worker: records what the page sends, lets the test reply. */
class FakeWorker {
  static last: FakeWorker;
  sent: WorkerRequest[] = [];
  terminated = false;
  onmessage: ((e: { data: WorkerReply }) => void) | null = null;
  onerror: ((e: { message: string; preventDefault(): void }) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  constructor() {
    FakeWorker.last = this;
  }
  postMessage(message: WorkerRequest) {
    if (!this.terminated) this.sent.push(message);
  }
  terminate() {
    this.terminated = true;
  }
  reply(data: WorkerReply) {
    this.onmessage?.({ data });
  }
  frames() {
    return this.sent.filter((m) => m.type === 'frame').length;
  }
}

/** A video whose frame callbacks the test fires by hand. */
function fakeVideo() {
  let callback: (() => void) | null = null;
  const video = {
    readyState: 4,
    currentTime: 0,
    videoWidth: 1280,
    videoHeight: 720,
    requestVideoFrameCallback: (cb: () => void) => (callback = cb),
  };
  const nextFrame = async () => {
    video.currentTime += 1 / 30;
    const cb = callback;
    callback = null;
    cb?.();
    await new Promise((r) => setTimeout(r, 0)); // let createImageBitmap resolve
  };
  return {
    video: video as unknown as HTMLVideoElement,
    nextFrame,
    waiting: () => callback !== null,
  };
}

async function started() {
  const { video, nextFrame, waiting } = fakeVideo();
  const source = new MediaPipeSource(video, () => ({ width: 1280, height: 720 }));
  const onFrame = vi.fn();
  const onFail = vi.fn();
  const starting = source.start(onFrame, onFail);
  FakeWorker.last.reply({ type: 'ready', delegate: 'CPU', renderer: null });
  await starting;
  return { worker: FakeWorker.last, nextFrame, waiting, onFrame, onFail };
}

describe('MediaPipeSource when tracking fails after start-up', () => {
  beforeEach(() => {
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal('document', { baseURI: 'http://localhost/' });
    vi.stubGlobal('createImageBitmap', async () => ({ close: vi.fn() }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sends frames and passes results on while the worker is healthy', async () => {
    const { worker, nextFrame, onFrame, onFail } = await started();
    await nextFrame();
    expect(worker.frames()).toBe(1);
    worker.reply({ type: 'result', t: 1, detections: { landmarks: [], handedness: [] } });
    expect(onFrame).toHaveBeenCalledWith({ t: 1, hands: [] });
    await nextFrame();
    expect(worker.frames()).toBe(2);
    expect(onFail).not.toHaveBeenCalled();
  });

  it('an error reply stops tracking: reports once, terminates the worker, sends no more frames', async () => {
    const { worker, nextFrame, waiting, onFail } = await started();
    await nextFrame();
    worker.reply({ type: 'error', message: 'WebGL context lost' });
    worker.reply({ type: 'error', message: 'again' });

    expect(onFail).toHaveBeenCalledTimes(1);
    expect(onFail.mock.calls[0]![0]).toEqual(new Error('WebGL context lost'));
    expect(worker.terminated).toBe(true);
    await nextFrame();
    expect(waiting()).toBe(false); // the frame loop has ended
    expect(worker.frames()).toBe(1);
  });

  it('a worker error event after start-up also stops tracking', async () => {
    const { worker, onFail } = await started();
    const preventDefault = vi.fn();
    worker.onerror?.({ message: 'Uncaught RangeError: out of memory', preventDefault });
    expect(onFail).toHaveBeenCalledWith(new Error('Uncaught RangeError: out of memory'));
    expect(preventDefault).toHaveBeenCalled();
    expect(worker.terminated).toBe(true);
  });

  it('an unreadable message from the worker also stops tracking', async () => {
    const { worker, onFail } = await started();
    worker.onmessageerror?.();
    expect(onFail).toHaveBeenCalledTimes(1);
    expect(worker.terminated).toBe(true);
  });
});
