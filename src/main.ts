import './style.css';
import { CameraError, startCamera } from './camera';
import { createTracker, type Tracker } from './tracking';
import { assignHands } from './gestures/handedness';
import { coverMap, createOverlay } from './ui/overlay';
import { createStartScreen } from './ui/startScreen';

const video = document.querySelector<HTMLVideoElement>('#camera')!;
const overlay = createOverlay(document.querySelector<HTMLCanvasElement>('#overlay')!);
const screen = createStartScreen(start);

let trackerPromise: Promise<Tracker> | undefined;
let running = false;

function setStatus(status: 'idle' | 'starting' | 'tracking' | 'error') {
  document.body.dataset.status = status;
}

async function start() {
  setStatus('starting');
  screen.showLoading();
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
  if (!running) {
    running = true;
    loop(tracker);
  }
}

function loop(tracker: Tracker) {
  let lastVideoTime = -1;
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
      const map = coverMap(video.videoWidth, video.videoHeight, innerWidth, innerHeight);
      overlay.draw(hands, map);
      setStatus('tracking');
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
