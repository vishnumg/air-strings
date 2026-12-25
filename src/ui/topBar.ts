export type LiveStatus = 'off' | 'live' | 'error';

const SPEAKER_ON = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>`;
const SPEAKER_OFF = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="m23 9-6 6"/><path d="m17 9 6 6"/></svg>`;

export type TopBarActions = {
  onMuteChange: (muted: boolean) => void;
  onUndo: () => void;
  onClear: () => void;
};

/** The thin bar over the video: title, "live" dot, undo, clear and mute buttons. */
export class TopBar {
  private readonly bar = document.querySelector<HTMLElement>('#top-bar')!;
  private readonly dot = this.bar.querySelector<HTMLElement>('.live-dot')!;
  private readonly mute = this.bar.querySelector<HTMLButtonElement>('#mute')!;
  private readonly undo = this.bar.querySelector<HTMLButtonElement>('#undo')!;
  private readonly clear = this.bar.querySelector<HTMLButtonElement>('#clear')!;
  muted = false;

  constructor(actions: TopBarActions) {
    this.renderMute();
    this.mute.addEventListener('click', () => {
      this.muted = !this.muted;
      this.renderMute();
      actions.onMuteChange(this.muted);
    });
    this.undo.addEventListener('click', actions.onUndo);
    this.clear.addEventListener('click', actions.onClear);
  }

  /** Undo and Clear are only enabled while there are strings to remove. */
  set stringCount(n: number) {
    this.undo.disabled = n === 0;
    this.clear.disabled = n === 0;
  }

  show(): void {
    this.bar.hidden = false;
  }

  get live(): LiveStatus {
    return this.dot.dataset.status as LiveStatus;
  }

  set live(status: LiveStatus) {
    this.dot.dataset.status = status;
  }

  private renderMute(): void {
    this.mute.innerHTML = this.muted ? SPEAKER_OFF : SPEAKER_ON;
    this.mute.setAttribute('aria-pressed', String(this.muted));
    this.mute.setAttribute('aria-label', this.muted ? 'Unmute' : 'Mute');
  }
}
