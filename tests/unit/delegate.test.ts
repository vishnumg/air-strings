import { describe, expect, it } from 'vitest';
import { delegateOverride, preferredDelegate } from '../../src/tracking/delegate';

describe('preferredDelegate', () => {
  it('uses the GPU on hardware WebGL', () => {
    expect(
      preferredDelegate('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)'),
    ).toBe('GPU');
    expect(
      preferredDelegate('ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)'),
    ).toBe('GPU');
    expect(preferredDelegate('Mesa Intel(R) UHD Graphics 620 (KBL GT2)')).toBe('GPU');
  });

  it('uses the CPU on software WebGL or without WebGL', () => {
    expect(
      preferredDelegate(
        'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
      ),
    ).toBe('CPU');
    expect(preferredDelegate('llvmpipe (LLVM 15.0.7, 256 bits)')).toBe('CPU');
    expect(
      preferredDelegate(
        'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)',
      ),
    ).toBe('CPU');
    expect(preferredDelegate(null)).toBe('CPU');
  });
});

describe('the ?delegate= override', () => {
  it('wins over the renderer check either way', () => {
    expect(preferredDelegate('llvmpipe (LLVM 15.0.7, 256 bits)', 'GPU')).toBe('GPU');
    expect(preferredDelegate('Mesa Intel(R) UHD Graphics 620 (KBL GT2)', 'CPU')).toBe('CPU');
    expect(preferredDelegate(null, 'GPU')).toBe('GPU');
  });

  it('accepts cpu or gpu in any case and ignores anything else', () => {
    expect(delegateOverride('gpu')).toBe('GPU');
    expect(delegateOverride('CPU')).toBe('CPU');
    expect(delegateOverride('Gpu')).toBe('GPU');
    expect(delegateOverride(null)).toBeNull();
    expect(delegateOverride('')).toBeNull();
    expect(delegateOverride('webgpu')).toBeNull();
  });
});
