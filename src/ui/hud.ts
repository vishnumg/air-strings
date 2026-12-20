import { POSES } from '../gestures/chordPose';
import type { ChordName } from '../gestures/types';

/** The chord legend table, shared by the start screen and the in-play HUD. */
export function legend(): HTMLTableElement {
  const table = document.createElement('table');
  table.className = 'legend';
  table.innerHTML = `<caption>Left-hand chords</caption>
    <thead><tr><th scope="col">Chord</th><th scope="col">Hold up</th></tr></thead>`;
  const body = table.createTBody();
  for (const { chord, fingers } of POSES) {
    const row = body.insertRow();
    row.insertCell().textContent = chord;
    row.insertCell().textContent = fingers;
  }
  const fist = body.insertRow();
  fist.insertCell().textContent = '—';
  fist.insertCell().textContent = 'Fist (clears the chord)';
  return table;
}

export function createHud(root: HTMLElement) {
  root.innerHTML = `
    <div class="chord-box">
      <span class="chord-caption">Chord</span>
      <output id="chord" class="chord" aria-live="polite">—</output>
    </div>`;
  root.append(legend());
  const chord = root.querySelector<HTMLOutputElement>('#chord')!;

  return {
    show() {
      root.hidden = false;
    },
    render(current: ChordName | null) {
      const text = current ?? '—';
      if (chord.textContent !== text) chord.textContent = text;
    },
  };
}
