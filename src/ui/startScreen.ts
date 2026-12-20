import type { CameraErrorKind } from '../camera';

export type ErrorKind = CameraErrorKind | 'load' | 'tracking';

const MESSAGES: Record<ErrorKind, string> = {
  denied:
    'Camera access was blocked. Allow the camera for this site (click the camera icon in the address bar), then press Retry.',
  'no-camera': 'No camera was found. Plug in a webcam, then press Retry.',
  'in-use':
    'The camera is in use by another app or tab, or could not be started. Close the other app, then press Retry.',
  unsupported:
    'This browser cannot use the camera. Use a recent desktop Chrome or Firefox over https or localhost.',
  load: 'Hand tracking could not be loaded. Check your connection and reload the page.',
  tracking:
    'Hand tracking needs WebGL, which is turned off or unavailable in this browser. Turn on hardware acceleration in the browser settings, then reload the page.',
};

const RETRYABLE: ReadonlySet<ErrorKind> = new Set(['denied', 'no-camera', 'in-use']);

export function createStartScreen(onStart: () => void) {
  const start = document.querySelector<HTMLElement>('#start-screen')!;
  const startButton = document.querySelector<HTMLButtonElement>('#start')!;
  const loading = document.querySelector<HTMLElement>('#loading')!;
  const error = document.querySelector<HTMLElement>('#error')!;
  const message = document.querySelector<HTMLElement>('#error-message')!;
  const retry = document.querySelector<HTMLButtonElement>('#retry')!;

  startButton.addEventListener('click', onStart);
  retry.addEventListener('click', onStart);

  return {
    showLoading() {
      startButton.disabled = true;
      retry.disabled = true;
      loading.hidden = false;
    },
    showError(kind: ErrorKind) {
      start.hidden = true;
      message.textContent = MESSAGES[kind];
      retry.hidden = !RETRYABLE.has(kind);
      retry.disabled = false;
      error.hidden = false;
      error.dataset.kind = kind;
    },
    hide() {
      start.hidden = true;
      error.hidden = true;
    },
  };
}
