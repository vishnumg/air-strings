/** WebGL renderers that are software rasterisers, where MediaPipe's GPU delegate is slower than CPU. */
const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|software|basic render driver/i;

/**
 * Which MediaPipe delegate to try first: GPU when WebGL is hardware-backed;
 * CPU when there's no WebGL or it runs in software (the GPU delegate there
 * hogs the shared GPU process and stalls drawing).
 */
export function preferredDelegate(webglRenderer: string | null): 'GPU' | 'CPU' {
  return webglRenderer && !SOFTWARE_RENDERER.test(webglRenderer) ? 'GPU' : 'CPU';
}

/** The WebGL renderer name seen from this (worker) context, or null without WebGL. */
export function webglRenderer(): string | null {
  try {
    const gl = new OffscreenCanvas(1, 1).getContext('webgl2');
    if (!gl) return null;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch {
    return null;
  }
}
