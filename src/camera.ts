export type CameraErrorKind = 'unsupported' | 'denied' | 'no-camera' | 'in-use';

export class CameraError extends Error {
  readonly kind: CameraErrorKind;
  constructor(kind: CameraErrorKind, cause?: unknown) {
    super(`Camera error: ${kind}`, { cause });
    this.kind = kind;
  }
}

/** Ask for the webcam and play it into `video`. Throws CameraError. */
export async function startCamera(video: HTMLVideoElement): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new CameraError('unsupported');
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
    });
  } catch (e) {
    throw new CameraError(kindOf(e), e);
  }
  video.srcObject = stream;
  await video.play();
  return stream;
}

function kindOf(e: unknown): CameraErrorKind {
  const name = e instanceof DOMException ? e.name : '';
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'denied';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'no-camera';
    case 'NotReadableError':
    case 'AbortError':
      return 'in-use';
    default:
      return 'unsupported';
  }
}
