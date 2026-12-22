// Shared by scripts/clip-e2e.mjs and scripts/bench-tracking.mjs: turns a local webcam clip
// into an MJPEG file that Chrome's fake camera plays, in a temp dir outside the repo that
// is deleted on exit. The clip itself is only read. Never commit a clip: the repo is public.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const FPS = 30; // Chrome plays MJPEG fake-capture files at 30 fps.
const MAX_WIDTH = 1280;

/** Chrome flags that make the fake camera play `mjpeg` without a permission prompt. */
export const fakeCameraArgs = (mjpeg) => [
  '--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream',
  '--autoplay-policy=no-user-gesture-required',
  `--use-file-for-fake-video-capture=${mjpeg}`,
];

export function fail(message) {
  console.error(message);
  process.exit(2);
}

/** System ffmpeg if installed, else the ffmpeg-static devDependency's binary. */
async function findFfmpeg() {
  if (spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0) return 'ffmpeg';
  try {
    const { default: bin } = await import('ffmpeg-static');
    if (bin && fs.existsSync(bin)) return bin;
  } catch {
    // not installed
  }
  fail(
    'ffmpeg not found. Install it (Debian/Ubuntu: `sudo apt install ffmpeg`; macOS: `brew install ffmpeg`),\n' +
      'or run `npm install` so the ffmpeg-static devDependency downloads its binary.',
  );
}

/** Converts to MJPEG at 30 fps, at most 1280 px wide, no audio, not mirrored. Returns seconds. */
function convert(ffmpeg, input, output) {
  const r = spawnSync(
    ffmpeg,
    [
      ...['-hide_banner', '-nostdin', '-y', '-i', input, '-an'],
      ...['-vf', `fps=${FPS},scale='trunc(min(${MAX_WIDTH},iw)/2)*2':-2`],
      ...['-q:v', '3', '-f', 'mjpeg', output],
    ],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  if (r.status !== 0) fail(`ffmpeg couldn't convert ${input}:\n${r.stderr.slice(-2000)}`);
  // Seconds from the frames actually written, which is exactly what Chrome will play
  // (webcam .webm files often carry no duration in their header).
  const frames = [...r.stderr.matchAll(/frame=\s*(\d+)/g)].at(-1)?.[1];
  const size = /Video: mjpeg[^\n]*?, (\d+x\d+)/.exec(r.stderr)?.[1] ?? '?';
  if (!frames || Number(frames) === 0) fail(`ffmpeg wrote no frames from ${input}`);
  return { seconds: Number(frames) / FPS, frames: Number(frames), size };
}

/**
 * Converts `video` to `<temp dir>/camera.mjpeg` and deletes the temp dir on any exit,
 * including fail() and Ctrl-C. Returns the file, the temp dir and the clip's frames,
 * size and seconds.
 */
export async function clipToFakeCamera(video) {
  const input = path.resolve(video);
  if (!fs.existsSync(input)) fail(`No such file: ${input}`);
  const ffmpeg = await findFfmpeg();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'airstrings-clip-'));
  process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130));

  const mjpeg = path.join(tmp, 'camera.mjpeg');
  console.log(`Converting ${input} with ${ffmpeg}…`);
  const clip = convert(ffmpeg, input, mjpeg);
  console.log(
    `→ ${mjpeg}: ${clip.frames} frames, ${clip.size}, ${clip.seconds.toFixed(2)} s at ${FPS} fps`,
  );
  return { mjpeg, tmp, ...clip };
}
