import { Container, Graphics, Text } from 'pixi.js';
import type { Vec2 } from '../types';

const HEIGHT = 26;
/** Gap between the bottom of the pill and the point it labels. */
const GAP = 30;

/**
 * A pill-shaped label centred above a point: dark fill, coloured outline, white text.
 * Drawn sharp, outside the bloom. The Text and the pill are only rebuilt when the
 * text or colour changes; moving it just sets the position.
 */
export class Label {
  readonly view = new Container();
  private readonly pill = new Graphics();
  private readonly text = new Text({
    text: '',
    anchor: 0.5,
    style: {
      fontFamily: ['system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      fontWeight: '600',
      fontSize: 15,
      fill: 0xffffff,
    },
  });
  private colour = '';

  constructor() {
    this.view.addChild(this.pill, this.text);
    this.text.y = -GAP - HEIGHT / 2 + 1;
  }

  update(at: Vec2, text: string, colour: string): void {
    this.view.position.set(at.x, at.y);
    if (text === this.text.text && colour === this.colour) return;
    this.text.text = text;
    this.colour = colour;
    const width = this.text.width + 22;
    this.pill
      .clear()
      .roundRect(-width / 2, -GAP - HEIGHT, width, HEIGHT, HEIGHT / 2)
      // A faint wide outline for the glow, then the pill itself.
      .stroke({ width: 6, color: colour, alpha: 0.2 })
      .fill({ color: 0x080a0e, alpha: 0.72 })
      .stroke({ width: 1.5, color: colour });
  }

  destroy(): void {
    this.view.destroy({ children: true });
  }
}
