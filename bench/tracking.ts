// Dev-only bench page: runs one tracking variant on the camera while drawing the app's
// overlay (eight long placed strings plus fingertip dots, with the real renderer) every
// display frame, and measures both. `npm run bench:tracking` (scripts/bench-tracking.mjs)
// opens it once per variant and delegate, as
//   /bench/tracking.html?variant=main-video&delegate=gpu&seconds=15&warmup=3
// and reads window.__bench when `done` is set.
import '../src/ui/styles.css';
import { emptyScene, STRING_COLOURS, type Scene } from '../src/interaction/scene';
import { render } from '../src/render/renderer';
import { startCamera } from '../src/render/video';
import { HandTracker } from '../src/tracking/handTracker';
import type { Hand, HandsFrame, Viewport } from '../src/types';
import type { DelegateMode } from './landmarker';
import { messageOf } from './landmarker';
import { startTracking, VARIANTS, type Sample, type Tracking, type Variant } from './variants';

const params = new URLSearchParams(location.search);
const variant = params.get('variant') as Variant;
/** gpu | cpu | auto (GPU first, CPU if GPU fails to start). */
const requestedDelegate = params.get('delegate') ?? 'auto';
const delegate = requestedDelegate === 'auto' ? 'auto' : requestedDelegate.toUpperCase();
const seconds = Number(params.get('seconds') ?? 15);
const warmupSeconds = Number(params.get('warmup') ?? 3);

const video = document.querySelector<HTMLVideoElement>('#camera')!;
const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
const ctx = canvas.getContext('2d')!;

const errors: string[] = [];
const addError = (message: string) => {
  // Keep distinct messages only, with a count, so a per-frame failure doesn't flood.
  const at = errors.findIndex((e) => e.replace(/ \(×\d+\)$/, '') === message);
  if (at < 0) return void errors.push(message);
  const n = Number(/ \(×(\d+)\)$/.exec(errors[at]!)?.[1] ?? 1) + 1;
  errors[at] = `${message} (×${n})`;
};
window.addEventListener('error', (e) => addError(e.message));
window.addEventListener('unhandledrejection', (e) => addError(messageOf(e.reason)));

export type BenchResult = {
  variant: string;
  requestedDelegate: string;
  ok: boolean;
  delegate: string | null;
  gpuError: string | null;
  pageRenderer: string | null;
  inferenceRenderer: string | null;
  camera: string;
  viewport: string;
  loadMs: number | null;
  seconds: number;
  refreshesPerSec: number;
  rendersPerSec: number;
  handFramesPerSec: number;
  inferenceMs: { p50: number; p95: number } | null;
  wrapMs: { p50: number; p95: number } | null;
  latencyMs: { p50: number; p95: number } | null;
  latencyFrom: 'captureTime' | 'presentationTime' | null;
  maxLongTaskMs: number;
  longTasks: number;
  maxFrameGapMs: number;
  handsDetected: number | null;
  errors: string[];
};

declare global {
  interface Window {
    __bench: { done: boolean; result: BenchResult | null; errors: string[] };
  }
}
window.__bench = { done: false, result: null, errors };

/** The WebGL renderer on this page (MediaPipe's GPU delegate uses WebGL too). */
function pageRenderer(): string | null {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return null;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

// ---- Drawing load: the app's frame() with eight long placed strings. ----

let viewport: Viewport = { width: window.innerWidth, height: window.innerHeight };
let scene: Scene = emptyScene();
let hands: HandsFrame | null = null;
let renders = 0;

function resize(): void {
  const dpr = window.devicePixelRatio || 1;
  viewport = { width: window.innerWidth, height: window.innerHeight };
  const w = Math.round(viewport.width * dpr);
  const h = Math.round(viewport.height * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

/** Eight long diagonals across the window, like tests/e2e/frameRate.spec.ts. */
function eightStrings(v: Viewport): Scene {
  const strings = Array.from({ length: 8 }, (_, i) => ({
    id: i + 1,
    a: { x: v.width * (0.04 + i * 0.03), y: v.height * 0.06 },
    b: { x: v.width * (0.96 - i * 0.03), y: v.height * 0.94 },
    colour: STRING_COLOURS[i % STRING_COLOURS.length]!,
  }));
  return { ...emptyScene(), strings, nextId: 9 };
}

/** Two open hands' fingertips, drawn when tracking sees none, so every run draws the same. */
function stillHands(v: Viewport): Hand[] {
  return ([0, 1] as const).map((id) => {
    const cx = v.width * (id === 0 ? 0.3 : 0.7);
    const tips = [-60, -30, 0, 30, 60].map((dx, i) => ({
      x: cx + dx,
      y: v.height * 0.45 - (i === 0 ? 0 : 40),
    }));
    return { id, tips, pinching: false, pinchPoint: tips[0]!, handSize: 120 };
  });
}

function frame(t: number): void {
  renders++;
  resize();
  const shown = hands?.hands.length ? hands : { t, hands: stillHands(viewport) };
  render(ctx, scene, shown, viewport, t);
  requestAnimationFrame(frame);
}

// ---- Independent meters. ----

let refreshes = 0;
let maxGapMs = 0;
let lastRefresh = performance.now();
function countRefresh(now: number): void {
  refreshes++;
  maxGapMs = Math.max(maxGapMs, now - lastRefresh);
  lastRefresh = now;
  requestAnimationFrame(countRefresh);
}

let maxLongTaskMs = 0;
let longTasks = 0;
try {
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      longTasks++;
      maxLongTaskMs = Math.max(maxLongTaskMs, e.duration);
    }
  }).observe({ type: 'longtask' });
} catch {
  addError('longtask PerformanceObserver unsupported');
}

// ---- The run. ----

const samples: Sample[] = [];
const quantile = (xs: number[], q: number) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
};
const round = (x: number) => Math.round(x * 10) / 10;
const p50p95 = (xs: number[]) =>
  xs.length ? { p50: round(quantile(xs, 0.5)), p95: round(quantile(xs, 0.95)) } : null;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const asset = (path: string) => new URL(`/${path}`, location.origin).href;

async function run(): Promise<BenchResult> {
  const base: BenchResult = {
    variant,
    requestedDelegate,
    ok: false,
    delegate: null,
    gpuError: null,
    pageRenderer: pageRenderer(),
    inferenceRenderer: null,
    camera: '',
    viewport: '',
    loadMs: null,
    seconds: 0,
    refreshesPerSec: 0,
    rendersPerSec: 0,
    handFramesPerSec: 0,
    inferenceMs: null,
    wrapMs: null,
    latencyMs: null,
    latencyFrom: null,
    maxLongTaskMs: 0,
    longTasks: 0,
    maxFrameGapMs: 0,
    handsDetected: null,
    errors,
  };
  if (!VARIANTS.includes(variant)) throw new Error(`Unknown variant ${variant}`);
  if (!['GPU', 'CPU', 'auto'].includes(delegate)) throw new Error(`Unknown delegate ${delegate}`);

  await startCamera(video);
  base.camera = `${video.videoWidth}x${video.videoHeight}`;
  resize();
  scene = eightStrings(viewport);
  base.viewport = `${viewport.width}x${viewport.height}@${window.devicePixelRatio}`;
  requestAnimationFrame(frame);
  requestAnimationFrame(countRefresh);

  const tracker = new HandTracker();
  let measuring = false;
  const t0 = performance.now();
  let tracking: Tracking;
  try {
    tracking = await startTracking(variant, {
      video,
      delegate: delegate as DelegateMode,
      // Both loader flavours, served by the dev server; the same files the build copies
      // to mediapipe/wasm (only the module flavour, which the app's worker uses).
      wasmPath: asset('node_modules/@mediapipe/tasks-vision/wasm'),
      modelPath: asset('models/hand_landmarker.task'),
      onResult: (detections, sample) => {
        const size = { width: video.videoWidth, height: video.videoHeight };
        hands = {
          t: sample.resultTime,
          hands: tracker.update(detections, size, viewport, sample.resultTime),
        };
        if (measuring) samples.push(sample);
      },
      onError: addError,
    });
  } catch (err) {
    addError(`Could not start: ${messageOf(err)}`);
    return base;
  }
  base.loadMs = Math.round(performance.now() - t0);
  base.delegate = tracking.delegate;
  base.inferenceRenderer = tracking.renderer;
  base.gpuError = tracking.gpuError;

  await wait(warmupSeconds * 1000);
  // Steady state from here.
  const start = performance.now();
  const r0 = { renders, refreshes };
  maxGapMs = 0;
  maxLongTaskMs = 0;
  longTasks = 0;
  measuring = true;
  await wait(seconds * 1000);
  measuring = false;
  const elapsed = (performance.now() - start) / 1000;
  tracking.stop();

  const latencies = samples.map((s) => s.resultTime - s.frameTime);
  const wraps = samples.flatMap((s) => (s.wrapMs === null ? [] : [s.wrapMs]));
  return {
    ...base,
    // Measured, and inference produced results.
    ok: samples.length > 0,
    seconds: round(elapsed),
    refreshesPerSec: round((refreshes - r0.refreshes) / elapsed),
    rendersPerSec: round((renders - r0.renders) / elapsed),
    handFramesPerSec: round(samples.length / elapsed),
    inferenceMs: p50p95(samples.map((s) => s.inferenceMs)),
    wrapMs: p50p95(wraps),
    latencyMs: p50p95(latencies),
    // Which frame clock latency is from: Chrome gives camera frames a captureTime.
    latencyFrom: samples[0]?.frameClock ?? null,
    maxLongTaskMs: Math.round(maxLongTaskMs),
    longTasks,
    maxFrameGapMs: Math.round(maxGapMs),
    handsDetected: samples.length
      ? round((100 * samples.filter((s) => s.hands > 0).length) / samples.length) / 100
      : null,
  };
}

run()
  .then((result) => (window.__bench.result = result))
  .catch((err: unknown) => addError(messageOf(err)))
  .finally(() => (window.__bench.done = true));
