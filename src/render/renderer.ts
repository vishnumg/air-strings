import { Application, Container, Graphics, Rectangle, Ticker } from 'pixi.js';
import { KawaseBlurFilter } from 'pixi-filters';
import { noteOf, type Scene } from '../interaction/scene';
import { midpoint, type HandsFrame, type Vec2, type Viewport } from '../types';
import { pulse } from './envelope';
import {
  bloomDotContext,
  bloomHandleContext,
  ContextCache,
  CYAN,
  dotContext,
  drawBloomLine,
  drawGlowLine,
  handleContext,
} from './glow';
import { Label } from './labels';
import {
  BloomGovernor,
  chooseGraphics,
  initialBloom,
  type BloomState,
  type GraphicsChoice,
  type GraphicsKind,
} from './quality';

/**
 * Bloom renders at this fraction of the canvas resolution: it's a blur, so it
 * loses little, and its passes cost about a quarter as much. Real tracking with
 * the GPU delegate shares the GPU, so keep it low.
 */
export const BLOOM_RESOLUTION = 0.5;

type Layers = { bloom: Container; sharp: Container; labels: Container };

/** What every view needs to draw: the layers, the shared shapes, and whether bloom is on. */
type Shared = { layers: Layers; contexts: ContextCache; bloom: boolean };

/** One drawn string: its glowing line, two handles and a label, in the three layers. */
class StringView {
  /** Points along the string. Two today; a polyline for the vibrating shape later. */
  readonly points: Vec2[] = [
    { x: 0, y: 0 },
    { x: 0, y: 0 },
  ];
  /** Frame number this view was last updated in; views left behind are removed. */
  seen = 0;
  private readonly line = new Graphics();
  private readonly bloomLine = new Graphics();
  private readonly handles = [new Graphics(), new Graphics()];
  private readonly bloomHandles = [new Graphics(), new Graphics()];
  private readonly label = new Label();
  /** Inputs the geometry was last built from. */
  private key = '';

  constructor(layers: Layers) {
    this.line.blendMode = 'add';
    layers.sharp.addChild(this.line, ...this.handles);
    layers.bloom.addChild(this.bloomLine, ...this.bloomHandles);
    layers.labels.addChild(this.label.view);
  }

  set visible(v: boolean) {
    this.line.visible = this.bloomLine.visible = this.label.view.visible = v;
    for (let i = 0; i < 2; i++) this.handles[i]!.visible = this.bloomHandles[i]!.visible = v;
  }

  update(shared: Shared, colour: string, intensity: number, label: string, labelAt: Vec2): void {
    // Quantised so a fading pluck rebuilds the line at most ~100 times, then never.
    const level = Math.round(intensity * 100) / 100;
    let key = `${colour}|${level}|${shared.bloom}`;
    for (const p of this.points) key += `|${p.x},${p.y}`;
    if (key !== this.key) {
      this.key = key;
      const { contexts, bloom } = shared;
      drawGlowLine(this.line, this.points, colour, level, !bloom);
      if (bloom) drawBloomLine(this.bloomLine, this.points, colour, level);
      const ends = [this.points[0]!, this.points.at(-1)!];
      for (let i = 0; i < 2; i++) {
        this.handles[i]!.context = contexts.get(handleContext, colour, !bloom);
        this.handles[i]!.position.set(ends[i]!.x, ends[i]!.y);
        this.bloomHandles[i]!.context = contexts.get(bloomHandleContext, colour);
        this.bloomHandles[i]!.position.set(ends[i]!.x, ends[i]!.y);
      }
    }
    this.label.update(labelAt, label, colour);
  }

  destroy(): void {
    // The lines own their geometry; the handles share cached contexts, which stay.
    this.line.destroy({ context: true });
    this.bloomLine.destroy({ context: true });
    for (let i = 0; i < 2; i++) {
      this.handles[i]!.destroy();
      this.bloomHandles[i]!.destroy();
    }
    this.label.destroy();
  }
}

/** Every fingertip dot, sharp and bloomed; grows if more tips ever appear. */
class Dots {
  private readonly sharp: Graphics[] = [];
  private readonly bloom: Graphics[] = [];
  private halo: boolean | null = null;

  /** Places a dot on every fingertip; returns how many are shown. */
  update(shared: Shared, hands: HandsFrame | null): number {
    const halo = !shared.bloom;
    if (halo !== this.halo) {
      this.halo = halo;
      for (const dot of this.sharp) dot.context = shared.contexts.get(dotContext, CYAN, halo);
    }
    let n = 0;
    for (const hand of hands?.hands ?? []) {
      for (const tip of hand.tips) {
        if (n === this.sharp.length) this.add(shared, halo);
        this.sharp[n]!.position.set(tip.x, tip.y);
        this.bloom[n]!.position.set(tip.x, tip.y);
        this.sharp[n]!.visible = this.bloom[n]!.visible = true;
        n++;
      }
    }
    for (let i = n; i < this.sharp.length; i++)
      this.sharp[i]!.visible = this.bloom[i]!.visible = false;
    return n;
  }

  private add({ layers, contexts }: Shared, halo: boolean): void {
    const dot = new Graphics(contexts.get(dotContext, CYAN, halo));
    dot.blendMode = 'add';
    this.sharp.push(layers.sharp.addChild(dot));
    this.bloom.push(layers.bloom.addChild(new Graphics(contexts.get(bloomDotContext, CYAN))));
  }
}

export type RendererOptions = { bloom: boolean | null; renderer: GraphicsKind | null };

/**
 * Draws frames with PixiJS onto the transparent canvas over the camera video: WebGL
 * with bloom on a GPU, Pixi's Canvas 2D renderer without (see `chooseGraphics`).
 * Owns no app state: every frame is derived from (scene, hands, viewport, t). It
 * caches display objects per string id and removes those of strings that are gone.
 */
export class Renderer {
  /** Which renderer draws and why. */
  readonly graphics: GraphicsChoice;
  /** The WebGL renderer's name (UNMASKED_RENDERER_WEBGL); null without WebGL. */
  readonly glRenderer: string | null;
  private readonly shared: Shared;
  private readonly views = new Map<number, StringView>();
  private readonly provisional: StringView;
  private readonly dots = new Dots();
  private readonly governor: BloomGovernor;
  private frameNo = 0;
  private size = { width: 0, height: 0, resolution: 0 };

  /** Start Pixi on `canvas`. Rejects if neither renderer can start. */
  static async create(canvas: HTMLCanvasElement, options: RendererOptions): Promise<Renderer> {
    const glRenderer = probeWebGL();
    let graphics = chooseGraphics(glRenderer, options.renderer);
    const start = async (kind: GraphicsKind, on: HTMLCanvasElement) => {
      const app = new Application();
      await app.init({
        canvas: on,
        // Only the chosen one: Pixi would otherwise silently try WebGPU, then Canvas.
        preference: [kind],
        backgroundAlpha: 0,
        antialias: true,
        resolution: window.devicePixelRatio || 1,
        autoDensity: true,
        width: window.innerWidth,
        height: window.innerHeight,
        // main.ts owns the frame loop and calls render() from its own rAF.
        autoStart: false,
        sharedTicker: false,
      });
      return app;
    };
    let app: Application;
    try {
      app = await start(graphics.kind, canvas);
    } catch (err) {
      if (graphics.kind !== 'webgl') throw err;
      // The probe saw WebGL but Pixi couldn't start it (blocklisted, lost context…). The
      // canvas may already hold a WebGL context, so draw with Canvas 2D on a fresh one.
      console.warn('WebGL renderer failed to start; drawing with Canvas 2D', err);
      const fresh = canvas.cloneNode() as HTMLCanvasElement;
      canvas.replaceWith(fresh);
      graphics = { kind: 'canvas', why: 'no-webgl' };
      app = await start('canvas', fresh);
    }
    // Pixi's housekeeping (texture GC, pointer checks) runs on its own system ticker, a
    // second rAF loop. Stop it and tick it from render(): main.ts owns the only loop.
    Ticker.system.autoStart = false;
    Ticker.system.stop();
    return new Renderer(app, graphics, glRenderer, options);
  }

  private constructor(
    private readonly app: Application,
    graphics: GraphicsChoice,
    glRenderer: string | null,
    options: RendererOptions,
  ) {
    this.graphics = graphics;
    this.glRenderer = glRenderer;
    this.governor = new BloomGovernor(initialBloom(graphics.kind, glRenderer, options.bloom));
    const layers: Layers = {
      bloom: new Container(),
      sharp: new Container(),
      labels: new Container(),
    };
    if (graphics.kind === 'webgl') {
      // Bloom: the bloom layer is the bright pass (the shapes that glow), blurred at
      // half resolution and added as light under the sharp shapes. Not
      // AdvancedBloomFilter: it adds back its half-resolution input, whose
      // un-antialiased edges show as stair-steps along every string.
      const bloom = new KawaseBlurFilter({ strength: 6, quality: 4 });
      bloom.resolution = BLOOM_RESOLUTION;
      bloom.padding = 0;
      bloom.blendMode = 'add';
      layers.bloom.filters = [bloom];
    }
    app.stage.addChild(layers.bloom, layers.sharp, layers.labels);
    this.shared = { layers, contexts: new ContextCache(), bloom: false };
    this.provisional = new StringView(layers);
  }

  get bloom(): BloomState {
    return this.governor.bloom;
  }

  /** How many strings have display objects (the provisional one not counted). */
  get drawnStrings(): number {
    return this.views.size;
  }

  /** Draws one frame from the latest scene and hands. */
  render(scene: Scene, hands: HandsFrame | null, viewport: Viewport, tMs: number): void {
    this.resize(viewport);
    this.governor.frame(tMs);
    const shared = this.shared;
    shared.bloom = this.governor.bloom.on;
    const frameNo = ++this.frameNo;

    for (const s of scene.strings) {
      let view = this.views.get(s.id);
      if (!view) this.views.set(s.id, (view = new StringView(shared.layers)));
      view.seen = frameNo;
      setEnds(view.points, s.a, s.b);
      view.update(
        shared,
        s.colour,
        0.35 + pulse(s.lastPluck, tMs),
        noteOf(s, viewport).name,
        midpoint(s.a, s.b),
      );
    }
    for (const [id, view] of this.views) {
      if (view.seen === frameNo) continue;
      view.destroy();
      this.views.delete(id);
    }

    const drawing = scene.gesture.kind === 'drawing' ? scene.gesture : null;
    this.provisional.visible = drawing !== null;
    if (drawing) {
      setEnds(this.provisional.points, drawing.a, drawing.b);
      this.provisional.update(
        shared,
        CYAN,
        1,
        `${noteOf(drawing, viewport).name} · new string`,
        midpoint(drawing.a, drawing.b),
      );
    }

    const tips = this.dots.update(shared, hands);
    // Skip the bloom passes when there's nothing to glow.
    shared.layers.bloom.visible =
      shared.bloom && (this.views.size > 0 || drawing !== null || tips > 0);
    Ticker.system.update(tMs);
    this.app.renderer.render(this.app.stage);
  }

  private resize(viewport: Viewport): void {
    const resolution = window.devicePixelRatio || 1;
    const { width, height } = viewport;
    const s = this.size;
    if (s.width === width && s.height === height && s.resolution === resolution) return;
    this.size = { width, height, resolution };
    this.app.renderer.resize(width, height, resolution);
    // Bloom the whole screen: no bounds to measure each frame, and a constant cost.
    this.shared.layers.bloom.filterArea = new Rectangle(0, 0, width, height);
  }
}

function setEnds(points: Vec2[], a: Vec2, b: Vec2): void {
  points[0]!.x = a.x;
  points[0]!.y = a.y;
  points[1]!.x = b.x;
  points[1]!.y = b.y;
}

/** The WebGL renderer's name from a throwaway context, or null when there's no WebGL. */
function probeWebGL(): string | null {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    if (!gl) return null;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch {
    return null;
  }
}
