import './ui/styles.css';
import { AudioEngine } from './audio/engine';
import {
  clearStrings,
  emptyScene,
  noteOf,
  removeLast,
  step,
  type Scene,
  type SceneEvent,
} from './interaction/scene';
import { bloomOverride, rendererOverride } from './render/quality';
import { Renderer } from './render/renderer';
import { CameraError, startCamera } from './render/video';
import { delegateOverride } from './tracking/delegate';
import type { HandSource } from './tracking/handSource';
import { MediaPipeSource } from './tracking/mediapipeSource';
import { ScriptedSource, type ScriptedFrame } from './tracking/scriptedSource';
import type { HandsFrame, Viewport } from './types';
import { StartScreen } from './ui/startScreen';
import { TopBar } from './ui/topBar';

const video = document.querySelector<HTMLVideoElement>('#camera')!;
const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
const banner = document.querySelector<HTMLElement>('#banner')!;
const params = new URLSearchParams(location.search);
const scripted = params.get('hands') === 'scripted';
// ?delegate=cpu|gpu forces the MediaPipe delegate, to compare them on a device.
const forcedDelegate = delegateOverride(params.get('delegate'));

// Drawing starts while the start screen shows. ?renderer=webgl|canvas and ?bloom=on|off
// override the automatic choices (render/quality.ts), to compare them on a device. If
// no renderer starts, the app still runs (tracking, sound), draws nothing, and says so.
let renderer: Renderer | null = null;
let rendererFailed = false;
const rendererReady = Renderer.create(canvas, {
  bloom: bloomOverride(params.get('bloom')),
  renderer: rendererOverride(params.get('renderer')),
}).then(
  (r) => (renderer = r),
  (err: unknown) => {
    console.warn('Drawing failed to start', err);
    rendererFailed = true;
  },
);
const problems: string[] = [];

let viewport: Viewport = { width: window.innerWidth, height: window.innerHeight };
let scene: Scene = emptyScene();
let hands: HandsFrame | null = null;
let audio: AudioEngine | null = null;
let source: HandSource | null = null;
const counts = { renderFrames: 0, handFrames: 0, plucks: 0 };
/** Names of the last few notes plucked, oldest first (for tests and the clip e2e summary). */
const recentNotes: string[] = [];

const topBar = new TopBar({
  onMuteChange: (muted) => audio?.setMuted(muted),
  onUndo: () => removeStrings(removeLast),
  onClear: () => removeStrings(clearStrings),
});
const startScreen = new StartScreen(() => void start());

async function start(): Promise<void> {
  // Created inside the click so the browser lets audio play.
  audio ??= new AudioEngine();
  void audio.resume();
  startScreen.starting();
  try {
    await startCamera(video);
  } catch (err) {
    if (!(err instanceof CameraError)) throw err;
    startScreen.showProblem(err.problem);
    return;
  }
  await rendererReady;
  startScreen.hide();
  topBar.show();
  window.addEventListener('keydown', onKeyDown);
  if (rendererFailed)
    showProblem(
      'Your browser couldn’t start graphics, so strings and fingertips can’t be drawn. Reload the page, or try another browser.',
    );
  else if (renderer?.graphics.why === 'no-webgl')
    showProblem(
      'WebGL isn’t available, so strings are drawn in a simpler style without the bloom glow. Turn on hardware acceleration in your browser settings for the full look.',
    );
  requestAnimationFrame(frame);

  source = scripted
    ? new ScriptedSource()
    : new MediaPipeSource(video, () => viewport, forcedDelegate);
  try {
    await source.start(onHands, (err) => {
      console.warn('Hand tracking stopped', err);
      trackingProblem(
        'Hand tracking stopped, so your hands won’t be seen. Reload the page to start it again.',
      );
    });
    topBar.live = 'live';
  } catch (err) {
    console.warn('Hand tracking failed to load', err);
    trackingProblem(
      'Hand tracking couldn’t load, so your hands won’t be seen. Check your connection and reload the page.',
    );
  }
}

function trackingProblem(message: string): void {
  topBar.live = 'error';
  showProblem(message);
}

function showProblem(message: string): void {
  problems.push(message);
  banner.textContent = problems.join(' ');
  banner.hidden = false;
}

function onHands(frame: HandsFrame): void {
  counts.handFrames++;
  hands = frame;
  const result = step(scene, frame, viewport);
  scene = result.scene;
  if (result.events.some(changesStrings)) topBar.stringCount = scene.strings.length;
  for (const event of result.events) {
    if (event.type !== 'pluck') continue;
    counts.plucks++;
    recentNotes.push(event.note.name);
    if (recentNotes.length > 64) recentNotes.shift();
    audio?.pluck(event.note.freq, event.pluck.velocity);
  }
}

const changesStrings = (e: SceneEvent) => e.type === 'placed' || e.type === 'deleted';

/**
 * Undo or Clear. A note already sounding rings out: nothing is sent to audio, and
 * the renderer drops the removed strings' display objects on the next frame.
 */
function removeStrings(remove: (scene: Scene) => { scene: Scene }): void {
  scene = remove(scene).scene;
  topBar.stringCount = scene.strings.length;
}

/** Ctrl+Z (Cmd+Z on a Mac) is Undo. Shift is left alone: there is no redo. */
function onKeyDown(e: KeyboardEvent): void {
  const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? e.metaKey : e.ctrlKey;
  if (!mod || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z') return;
  e.preventDefault();
  removeStrings(removeLast);
}

/** Drawing runs every display frame, independent of how often tracking runs. */
function frame(t: number): void {
  counts.renderFrames++;
  resize();
  renderer?.render(scene, hands, viewport, t);
  requestAnimationFrame(frame);
}

function resize(): void {
  if (viewport.width !== window.innerWidth || viewport.height !== window.innerHeight)
    viewport = { width: window.innerWidth, height: window.innerHeight };
}

// Read-only view of the app for end-to-end tests and debugging, plus the
// scripted hand input when the page is opened with ?hands=scripted.
Object.assign(window, {
  __airstrings: {
    state: () => ({
      screen: startScreen.state,
      problem: startScreen.problemKind,
      live: topBar.live,
      trackingDelegate: source instanceof MediaPipeSource ? source.delegate : null,
      muted: topBar.muted,
      gesture: scene.gesture.kind,
      provisionalNote:
        scene.gesture.kind === 'drawing' ? noteOf(scene.gesture, viewport).name : null,
      strings: scene.strings.map((s) => ({
        id: s.id,
        colour: s.colour,
        note: noteOf(s, viewport).name,
        a: s.a,
        b: s.b,
      })),
      viewport,
      graphics: renderer?.graphics ?? (rendererFailed ? 'failed' : 'starting'),
      glRenderer: renderer?.glRenderer ?? null,
      bloom: renderer?.bloom ?? null,
      drawnStrings: renderer?.drawnStrings ?? 0,
      ...counts,
      recentNotes: [...recentNotes],
      audioPeak: audio?.peak() ?? 0,
    }),
    failTracking: () => {
      if (!(source instanceof MediaPipeSource)) throw new Error('Real tracking is not running');
      source.failNextFrame();
    },
    pushHands: (frame: ScriptedFrame) => {
      if (!(source instanceof ScriptedSource))
        throw new Error('Open the page with ?hands=scripted');
      source.push(frame);
    },
  },
});
