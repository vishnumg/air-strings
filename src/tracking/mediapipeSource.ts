import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { distance, midpoint, type Hand, type HandsFrame, type Vec2, type Viewport } from '../types';
import { toScreen, type HandSource } from './handSource';
import { OneEuroFilter } from './oneEuro';
import { nextPinching } from './pinch';

const WASM_PATH = `${import.meta.env.BASE_URL}mediapipe/wasm`;
const MODEL_PATH = `${import.meta.env.BASE_URL}models/hand_landmarker.task`;

const WRIST = 0;
const MIDDLE_MCP = 9;
const TIP_LANDMARKS = [4, 8, 12, 16, 20];

type Track = { filters: Map<number, [OneEuroFilter, OneEuroFilter]>; pinching: boolean };

/** MediaPipe HandLandmarker on the live camera, run once per new video frame. */
export class MediaPipeSource implements HandSource {
  private tracks: (Track | null)[] = [null, null];

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly viewport: () => Viewport,
  ) {}

  async start(onFrame: (frame: HandsFrame) => void): Promise<void> {
    const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
    const create = (delegate: 'GPU' | 'CPU') =>
      HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL_PATH, delegate },
        runningMode: 'VIDEO',
        numHands: 2,
      });
    const landmarker = await create('GPU').catch(() => create('CPU'));

    let lastVideoTime = -1;
    const tick = () => {
      if (this.video.readyState >= 2 && this.video.currentTime !== lastVideoTime) {
        lastVideoTime = this.video.currentTime;
        const t = performance.now();
        const result = landmarker.detectForVideo(this.video, t);
        onFrame({ t, hands: this.toHands(result, t) });
      }
      schedule();
    };
    const schedule = () =>
      'requestVideoFrameCallback' in this.video
        ? this.video.requestVideoFrameCallback(tick)
        : requestAnimationFrame(tick);
    schedule();
  }

  private toHands(result: ReturnType<HandLandmarker['detectForVideo']>, t: number): Hand[] {
    const video = { width: this.video.videoWidth, height: this.video.videoHeight };
    const viewport = this.viewport();
    const seen: Hand[] = [];
    result.landmarks.forEach((landmarks, i) => {
      // Handedness keeps each hand's smoothing and pinch state stable across frames.
      const side = result.handedness[i]?.[0]?.categoryName;
      let id: 0 | 1 = side === 'Left' ? 0 : 1;
      if (seen.some((h) => h.id === id)) id = id === 0 ? 1 : 0;
      const track = (this.tracks[id] ??= { filters: new Map(), pinching: false });

      const point = (index: number): Vec2 => {
        const raw = toScreen(landmarks[index]!, video, viewport);
        let filters = track.filters.get(index);
        if (!filters) {
          filters = [new OneEuroFilter(), new OneEuroFilter()];
          track.filters.set(index, filters);
        }
        return { x: filters[0].filter(raw.x, t), y: filters[1].filter(raw.y, t) };
      };
      const tips = TIP_LANDMARKS.map(point);
      const handSize = Math.max(1, distance(point(WRIST), point(MIDDLE_MCP)));
      track.pinching = nextPinching(track.pinching, distance(tips[0]!, tips[1]!) / handSize);
      seen.push({
        id,
        tips,
        pinching: track.pinching,
        pinchPoint: midpoint(tips[0]!, tips[1]!),
        handSize,
      });
    });
    // A hand that left the view starts afresh when it comes back.
    for (const id of [0, 1] as const) if (!seen.some((h) => h.id === id)) this.tracks[id] = null;
    return seen;
  }
}
