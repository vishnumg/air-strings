#!/usr/bin/env node
// npm run e2e:clip -- <video> [--delegate cpu|gpu] [--headless]
//
// Replays your own webcam recording through the real hand model: converts it to an
// MJPEG file in a temp dir outside the repo, runs tests/e2e/clip.spec.ts with Chrome's
// fake camera reading that file, then deletes the file. The clip itself is only read.
// Never commit a clip: the repo is public.
import { spawn } from 'node:child_process';
import { clipToFakeCamera, fail } from './lib/clip.mjs';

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

const opts = parseArgs(process.argv.slice(2));
const { mjpeg, tmp, ...clip } = await clipToFakeCamera(opts.video);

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
