// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { createHud } from './hud';

describe('HUD', () => {
  let root: HTMLElement;
  let hud: ReturnType<typeof createHud>;

  beforeEach(() => {
    document.body.innerHTML = '<div id="hud"></div>';
    root = document.querySelector('#hud')!;
    hud = createHud(root);
  });

  it('shows the current chord, or a dash when none is held', () => {
    const chord = () => root.querySelector('#chord')!.textContent;
    expect(chord()).toBe('—');
    hud.render('Am');
    expect(chord()).toBe('Am');
    hud.render(null);
    expect(chord()).toBe('—');
  });

  it('pulses the strum zone and the chord label on each stroke', () => {
    const zone = root.querySelector('#strum-zone')!;
    const box = root.querySelector('#chord')!.parentElement!;
    expect(zone.classList.contains('pulse')).toBe(false);
    hud.pulse('up');
    expect(zone.classList.contains('pulse')).toBe(true);
    expect(box.classList.contains('pulse')).toBe(true);
    expect((zone as HTMLElement).dataset.dir).toBe('up');
  });
});
