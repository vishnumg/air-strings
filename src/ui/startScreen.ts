import type { CameraProblem } from '../render/video';

const MESSAGES: Record<CameraProblem, string> = {
  denied:
    'Camera access is blocked. Click the camera icon in your browser’s address bar, allow the camera for this site, then press Try again.',
  'no-camera': 'No camera was found. Connect a webcam, then press Try again.',
  'in-use': 'The camera is in use by another app. Close that app, then press Try again.',
  insecure:
    'The camera only works on a secure page. Open AirStrings over https:// or from http://localhost.',
};

/** The screen shown before the camera starts, and when it can't. */
export class StartScreen {
  private readonly screen = document.querySelector<HTMLElement>('#start-screen')!;
  private readonly problem = this.screen.querySelector<HTMLElement>('#problem')!;
  private readonly button = this.screen.querySelector<HTMLButtonElement>('#start')!;
  state: 'start' | 'starting' | 'problem' | 'hidden' = 'start';
  problemKind: CameraProblem | null = null;

  constructor(onStart: () => void) {
    this.button.addEventListener('click', onStart);
  }

  starting(): void {
    this.state = 'starting';
    this.button.disabled = true;
    this.button.textContent = 'Starting…';
  }

  showProblem(kind: CameraProblem): void {
    this.state = 'problem';
    this.problemKind = kind;
    this.problem.textContent = MESSAGES[kind];
    this.problem.dataset.problem = kind;
    this.problem.hidden = false;
    this.button.disabled = false;
    this.button.textContent = 'Try again';
    // Retrying can't fix an insecure page.
    this.button.hidden = kind === 'insecure';
  }

  hide(): void {
    this.state = 'hidden';
    this.screen.hidden = true;
  }
}
