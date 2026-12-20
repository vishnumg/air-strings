import { POSES } from '../gestures/chordPose';
import { ZONE } from '../gestures/strum';
import type { ChordName } from '../gestures/types';
import type { ScreenMap } from './overlay';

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
    <div id="strum-zone" class="strum-zone"><span>Strum here</span></div>
    <div class="chord-box">
      <span class="chord-caption">Chord</span>
      <output id="chord" class="chord" aria-live="polite">—</output>
    </div>`;
  const legendBox = document.createElement('div');
  legendBox.className = 'hud-legend';
  legendBox.append(legend());
  root.append(legendBox);
  const chord = root.querySelector<HTMLOutputElement>('#chord')!;
  const zone = root.querySelector<HTMLElement>('#strum-zone')!;
  const pulsing = [zone, chord.parentElement!];

  return {
    show() {
      root.hidden = false;
    },
    render(current: ChordName | null) {
      const text = current ?? '—';
      if (chord.textContent !== text) chord.textContent = text;
    },
    /** Place the strum zone over the part of the camera image it covers. */
    layout(map: ScreenMap) {
      const a = map({ x: ZONE.left, y: ZONE.top });
      const b = map({ x: ZONE.right, y: ZONE.bottom });
      const left = Math.max(0, a.x);
      const css = `left:${left}px;top:${a.y}px;width:${Math.min(innerWidth, b.x) - left}px;height:${b.y - a.y}px`;
      if (zone.style.cssText !== css) zone.style.cssText = css;
    },
    /** Flash the strum zone and chord label for one stroke. */
    pulse(dir: 'down' | 'up') {
      for (const el of pulsing) {
        el.classList.remove('pulse');
        void el.offsetWidth; // restart the CSS animation
        el.classList.add('pulse');
        el.dataset.dir = dir;
      }
    },
  };
}
