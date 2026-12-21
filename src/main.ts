import './ui/styles.css';
import { AudioEngine } from './audio/engine';
import { emptyScene, noteOf, step, type Scene } from './interaction/scene';
import { render } from './render/renderer';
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
const ctx = canvas.getContext('2d')!;
const params = new URLSearchParams(location.search);
const scripted = params.get('hands') === 'scripted';
// ?delegate=cpu|gpu forces the MediaPipe delegate, to compare them on a device.
const forcedDelegate = delegateOverride(params.get('delegate'));

let viewport: Viewport = { width: window.innerWidth, height: window.innerHeight };
let scene: Scene = emptyScene();
let hands: HandsFrame | null = null;
let audio: AudioEngine | null = null;
let source: HandSource | null = null;
const counts = { renderFrames: 0, handFrames: 0, plucks: 0 };
/** Names of the last few notes plucked, oldest first (for tests and the clip e2e summary). */
const recentNotes: string[] = [];

const topBar = new TopBar((muted) => audio?.setMuted(muted));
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
  startScreen.hide();
  topBar.show();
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
  banner.textContent = message;
  banner.hidden = false;
}

function onHands(frame: HandsFrame): void {
  counts.handFrames++;
  hands = frame;
  const result = step(scene, frame, viewport);
  scene = result.scene;
  for (const event of result.events) {
    if (event.type !== 'pluck') continue;
    counts.plucks++;
    recentNotes.push(event.note.name);
    if (recentNotes.length > 64) recentNotes.shift();
    audio?.pluck(event.note.freq, event.pluck.velocity);
  }
}

/** Drawing runs every display frame, independent of how often tracking runs. */
function frame(t: number): void {
  counts.renderFrames++;
  resize();
  render(ctx, scene, hands, viewport, t);
  requestAnimationFrame(frame);
}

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
