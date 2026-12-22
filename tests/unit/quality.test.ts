import { describe, expect, it } from 'vitest';
import {
  BloomGovernor,
  bloomOverride,
  chooseGraphics,
  initialBloom,
  rendererOverride,
} from '../../src/render/quality';

const SWIFTSHADER =
  'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)';
const RTX = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Laptop GPU, OpenGL 4.5)';

/** Feed `seconds` of frames at `fps`, starting at `t0`; returns the time after the last frame. */
function run(g: BloomGovernor, fps: number, seconds: number, t0 = 0): number {
  const dt = 1000 / fps;
  let t = t0;
  for (let i = 0; i < fps * seconds; i++, t += dt) g.frame(t);
  return t;
}

describe('chooseGraphics', () => {
  it('draws with WebGL on a GPU', () => {
    expect(chooseGraphics(RTX, null)).toEqual({ kind: 'webgl', why: 'hardware-gl' });
  });

  it('falls back to Canvas 2D on software WebGL or without WebGL', () => {
    expect(chooseGraphics(SWIFTSHADER, null)).toEqual({ kind: 'canvas', why: 'software-gl' });
    expect(chooseGraphics(null, null)).toEqual({ kind: 'canvas', why: 'no-webgl' });
  });

  it('?renderer= overrides the check', () => {
    expect(chooseGraphics(SWIFTSHADER, 'webgl')).toEqual({ kind: 'webgl', why: 'forced' });
    expect(chooseGraphics(RTX, 'canvas')).toEqual({ kind: 'canvas', why: 'forced' });
    expect(rendererOverride(' WebGL ')).toBe('webgl');
    expect(rendererOverride('gpu')).toBeNull();
  });
});

describe('initialBloom', () => {
  it('has no bloom with Canvas 2D, even when asked', () => {
    expect(initialBloom('canvas', RTX, true)).toEqual({ on: false, reason: 'canvas' });
  });

  it('starts with bloom on hardware WebGL', () => {
    expect(initialBloom('webgl', RTX, null)).toEqual({ on: true, reason: 'default' });
    expect(initialBloom('webgl', null, null)).toEqual({ on: true, reason: 'default' });
  });

  it('starts without bloom on software WebGL', () => {
    expect(initialBloom('webgl', SWIFTSHADER, null)).toEqual({ on: false, reason: 'software-gl' });
    expect(initialBloom('webgl', 'llvmpipe (LLVM 15.0.7, 256 bits)', null).on).toBe(false);
  });

  it('?bloom= overrides the renderer check either way', () => {
    expect(initialBloom('webgl', SWIFTSHADER, true)).toEqual({ on: true, reason: 'forced' });
    expect(initialBloom('webgl', RTX, false)).toEqual({ on: false, reason: 'forced' });
  });
});

describe('bloomOverride', () => {
  it('reads on/off, ignores anything else', () => {
    expect(bloomOverride('on')).toBe(true);
    expect(bloomOverride(' OFF ')).toBe(false);
    expect(bloomOverride('yes')).toBeNull();
    expect(bloomOverride(null)).toBeNull();
  });
});

describe('BloomGovernor', () => {
  it('keeps bloom on at the display rate', () => {
    const g = new BloomGovernor(initialBloom('webgl', RTX, null));
    run(g, 60, 30);
    expect(g.bloom).toEqual({ on: true, reason: 'default' });
  });

  it('turns bloom off after about 4 s of a low frame rate', () => {
    const g = new BloomGovernor(initialBloom('webgl', RTX, null));
    const t = run(g, 30, 3);
    expect(g.bloom.on).toBe(true); // one slow window is not enough
    run(g, 30, 3, t);
    expect(g.bloom).toEqual({ on: false, reason: 'slow' });
  });

  it('a brief stall between good stretches does not turn bloom off', () => {
    const g = new BloomGovernor(initialBloom('webgl', RTX, null));
    let t = run(g, 60, 3);
    t = run(g, 30, 1.5, t);
    t = run(g, 60, 3, t);
    run(g, 30, 1.5, t);
    expect(g.bloom.on).toBe(true);
  });

  it('a hidden tab (no frames for a while) is not counted as slow', () => {
    const g = new BloomGovernor(initialBloom('webgl', RTX, null));
    let t = 0;
    // One frame every 500 ms: each gap restarts the window.
    for (let i = 0; i < 40; i++, t += 500) g.frame(t);
    expect(g.bloom.on).toBe(true);
  });

  it('leaves forced bloom alone and never turns bloom back on', () => {
    const forced = new BloomGovernor(initialBloom('webgl', SWIFTSHADER, true));
    run(forced, 20, 20);
    expect(forced.bloom).toEqual({ on: true, reason: 'forced' });

    const off = new BloomGovernor(initialBloom('webgl', SWIFTSHADER, null));
    run(off, 60, 20);
    expect(off.bloom).toEqual({ on: false, reason: 'software-gl' });
  });
});
