import './style.css';
import { CameraError, startCamera } from './camera';
import { createTracker, type Tracker } from './tracking';
import { assignHands } from './gestures/handedness';
import { initialChordState, stepChord } from './gestures/chordPose';
import { initialStrumState, stepStrum } from './gestures/strum';
import { VOICINGS } from './audio/chords';
import { createSynth } from './audio/synth';
import { createHud, legend } from './ui/hud';
import { coverMap, createOverlay } from './ui/overlay';
import { createStartScreen } from './ui/startScreen';

const video = document.querySelector<HTMLVideoElement>('#camera')!;
const overlay = createOverlay(document.querySelector<HTMLCanvasElement>('#overlay')!);
const screen = createStartScreen(start);
const synth = createSynth((state) => (document.body.dataset.audio = state));
const hud = createHud(document.querySelector<HTMLElement>('#hud')!);
document.querySelector('#legend-slot')!.append(legend());

let trackerPromise: Promise<Tracker> | undefined;
let running = false;

function setStatus(status: 'idle' | 'starting' | 'tracking' | 'error') {
  document.body.dataset.status = status;
}

async function start() {
  setStatus('starting');
  screen.showLoading();
  synth.resume(); // must happen inside the click, before any await
  trackerPromise ??= createTracker();
  // Keep a rejection from surfacing as unhandled while we wait for the camera.
  trackerPromise.catch(() => {});

  try {
    await startCamera(video);
  } catch (e) {
    setStatus('error');
    screen.showError(e instanceof CameraError ? e.kind : 'unsupported');
    return;
  }

  let tracker: Tracker;
  try {
    tracker = await trackerPromise;
  } catch (e) {
    console.error(e);
    setStatus('error');
    screen.showError('load');
    return;
  }

  screen.hide();
  hud.show();
  if (!running) {
    running = true;
    loop(tracker);
  }
}

function loop(tracker: Tracker) {
  let lastVideoTime = -1;
  let chord = initialChordState;
  let strum = initialStrumState;
  const frame = () => {
    if (
      video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
      video.currentTime !== lastVideoTime
    ) {
      lastVideoTime = video.currentTime;
      const t = performance.now();
      let detected;
      try {
        detected = tracker.detect(video, t);
      } catch (e) {
        console.error(e);
        setStatus('error');
        screen.showError('tracking');
        return;
      }
      const hands = assignHands(detected, t);
      chord = stepChord(chord, hands.chord);
      const stroke = stepStrum(strum, hands.strum, t);
      strum = stroke.state;
      if (stroke.event) {
        const { dir, velocity } = stroke.event;
        if (chord.current) synth.strum(VOICINGS[chord.current], dir, velocity);
        hud.pulse(dir);
      }
      const map = coverMap(video.videoWidth, video.videoHeight, innerWidth, innerHeight);
      overlay.draw(hands, map);
      hud.layout(map);
      hud.render(chord.current);
      setStatus('tracking');
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
