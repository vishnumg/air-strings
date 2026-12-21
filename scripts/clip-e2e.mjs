#!/usr/bin/env node
// npm run e2e:clip -- <video> [--delegate cpu|gpu] [--headless]
//
// Replays your own webcam recording through the real hand model: converts it to an
// MJPEG file in a temp dir outside the repo, runs tests/e2e/clip.spec.ts with Chrome's
// fake camera reading that file, then deletes the file. The clip itself is only read.
// Never commit a clip: the repo is public.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const FPS = 30; // Chrome plays MJPEG fake-capture files at 30 fps.
const MAX_WIDTH = 1280;

const usage = 'Usage: npm run e2e:clip -- <video> [--delegate cpu|gpu] [--headed | --headless]';

function parseArgs(argv) {
  const opts = { video: null, delegate: null, headed: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--headed') opts.headed = true;
    else if (a === '--headless') opts.headed = false;
    else if (a === '--delegate') opts.delegate = argv[++i];
    else if (a.startsWith('--delegate=')) opts.delegate = a.slice('--delegate='.length);
    else if (a === '-h' || a === '--help') {
      console.log(usage);
      process.exit(0);
    } else if (a.startsWith('-')) fail(`Unknown option ${a}\n${usage}`);
    else if (opts.video) fail(`Only one video, please\n${usage}`);
    else opts.video = a;
  }
  if (!opts.video) fail(usage);
  if (opts.delegate !== null && !['cpu', 'gpu'].includes(opts.delegate))
    fail(`--delegate must be cpu or gpu\n${usage}`);
  return opts;
}

function fail(message) {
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

const opts = parseArgs(process.argv.slice(2));
const input = path.resolve(opts.video);
if (!fs.existsSync(input)) fail(`No such file: ${input}`);

const ffmpeg = await findFfmpeg();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'airstrings-clip-'));
// Runs on every exit, including fail() and Ctrl-C.
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130));

const mjpeg = path.join(tmp, 'camera.mjpeg');
console.log(`Converting ${input} with ${ffmpeg}…`);
const clip = convert(ffmpeg, input, mjpeg);
console.log(
  `→ ${mjpeg}: ${clip.frames} frames, ${clip.size}, ${clip.seconds.toFixed(2)} s at ${FPS} fps`,
);

const args = ['playwright', 'test', '--project=clip', '--reporter=list'];
if (opts.headed) args.push('--headed');
const child = spawn('npx', args, {
  stdio: 'inherit',
  env: {
    ...process.env,
    AIRSTRINGS_CLIP_FILE: mjpeg,
    AIRSTRINGS_CLIP_SECONDS: String(clip.seconds),
    ...(opts.delegate ? { AIRSTRINGS_CLIP_DELEGATE: opts.delegate } : {}),
  },
});
const status = await new Promise((resolve) => child.on('exit', (code) => resolve(code ?? 1)));
console.log(`Deleted ${tmp}. Summary and screenshots: test-results/clip/`);
process.exit(status);
