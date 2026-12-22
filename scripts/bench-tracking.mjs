#!/usr/bin/env node
// npm run bench:tracking -- <clip> [--headless] [--seconds 15]
//
// Compares hand-tracking architectures on your machine. Converts the clip to Chrome's
// fake camera (scripts/lib/clip.mjs), serves the dev-only bench page (bench/tracking.html)
// with the vite dev server, and runs each variant × delegate in a fresh browser, headed
// (real GPU) unless --headless. Each run draws the app's overlay (eight long strings and
// fingertip dots) every frame while tracking. Then it runs the winning variant once more
// with GPU-first-then-CPU fallback. Prints a table; writes test-results/bench/tracking.json.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { clipToFakeCamera, fail, fakeCameraArgs } from './lib/clip.mjs';

const VARIANTS = ['main-video', 'worker-bitmap', 'worker-videoframe'];
const DELEGATES = ['gpu', 'cpu'];
const WARMUP_SECONDS = 3;
const OUT = 'test-results/bench/tracking.json';
const usage = 'Usage: npm run bench:tracking -- <clip> [--headless] [--seconds 15]';

function parseArgs(argv) {
  const opts = { video: null, headed: true, seconds: 15 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--headless') opts.headed = false;
    else if (a === '--headed') opts.headed = true;
    else if (a === '--seconds') opts.seconds = Number(argv[++i]);
    else if (a.startsWith('--seconds=')) opts.seconds = Number(a.slice('--seconds='.length));
    else if (a === '-h' || a === '--help') {
      console.log(usage);
      process.exit(0);
    } else if (a.startsWith('-')) fail(`Unknown option ${a}\n${usage}`);
    else if (opts.video) fail(`Only one clip, please\n${usage}`);
    else opts.video = a;
  }
  if (!opts.video) fail(usage);
  if (!(opts.seconds > 0)) fail(`--seconds must be a positive number\n${usage}`);
  return opts;
}

/** One variant × delegate in a fresh browser. Never throws: failures go in the result. */
async function runOne(baseUrl, mjpeg, opts, variant, delegate) {
  const label = `${variant} / ${delegate}`;
  const failed = (message, extra = {}) => ({
    variant,
    requestedDelegate: delegate,
    ok: false,
    errors: [message],
    ...extra,
  });
  let browser;
  try {
    browser = await chromium.launch({
      headless: !opts.headed,
      args: [...fakeCameraArgs(mjpeg), ...(opts.headed ? ['--start-maximized'] : [])],
    });
    // Headed: the real window and devicePixelRatio. Headless: the reported 1515×1065 @2×.
    const context = await browser.newContext(
      opts.headed
        ? { viewport: null }
        : { viewport: { width: 1515, height: 1065 }, deviceScaleFactor: 2 },
    );
    const page = await context.newPage();
    const consoleErrors = [];
    page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));
    // MediaPipe logs its own INFO/WARNING lines through console.error; those aren't failures.
    page.on('console', (m) => {
      const text = m.text();
      if (m.type() === 'error' && !/^(INFO|WARNING):|^[IW]\d{4} /.test(text))
        consoleErrors.push(text.slice(0, 300));
    });
    const query = new URLSearchParams({
      variant,
      delegate,
      seconds: String(opts.seconds),
      warmup: String(WARMUP_SECONDS),
    });
    await page.goto(`${baseUrl}bench/tracking.html?${query}`);
    // Polled on a timer, not rAF, so a run that starves the page still finishes.
    await page.waitForFunction(() => window.__bench?.done, null, {
      timeout: (opts.seconds + WARMUP_SECONDS + 150) * 1000,
      polling: 1000,
    });
    const bench = await page.evaluate(() => window.__bench);
    const result = bench.result ?? failed('The bench page failed');
    for (const e of [...bench.errors, ...consoleErrors])
      if (!result.errors.includes(e)) result.errors.push(e);
    console.log(`  ${label}: ${result.ok ? 'ok' : 'NO RESULTS'}${summarise(result)}`);
    return result;
  } catch (err) {
    const result = failed(err instanceof Error ? err.message.split('\n')[0] : String(err));
    console.log(`  ${label}: FAILED ${result.errors[0]}`);
    return result;
  } finally {
    await browser?.close();
  }
}

const summarise = (r) =>
  r.seconds
    ? ` (${r.delegate}, ${r.handFramesPerSec} hand frames/s, ${r.rendersPerSec} renders/s)`
    : ` ${r.errors?.[0] ?? ''}`;

/**
 * The variant to try with GPU-first fallback: among GPU runs that worked and kept drawing at
 * ≥90% of the refresh rate, the most hand frames per second (then lowest p95 latency). If none
 * kept drawing up, the one that drew best.
 */
function pickWinner(results) {
  const gpu = results.filter((r) => r.ok && r.requestedDelegate === 'gpu' && r.delegate === 'GPU');
  if (!gpu.length) return null;
  // The display rate: the best refresh rate any run saw (a blocked main thread lowers the
  // refresh counter too, so a run's own refresh rate can't be the yardstick).
  const display = Math.max(...results.map((r) => r.refreshesPerSec ?? 0));
  const smooth = gpu.filter((r) => r.rendersPerSec >= 0.9 * display);
  const pool = smooth.length ? smooth : gpu;
  const score = smooth.length
    ? (r) => [r.handFramesPerSec, -(r.latencyMs?.p95 ?? Infinity)]
    : (r) => [r.rendersPerSec, r.handFramesPerSec];
  return pool.reduce((best, r) => {
    const [a1, a2] = score(r);
    const [b1, b2] = score(best);
    return a1 > b1 || (a1 === b1 && a2 > b2) ? r : best;
  }).variant;
}

const pair = (x) => (x ? `${x.p50}/${x.p95}` : '-');
function table(results) {
  const rows = results.map((r) => ({
    run: `${r.variant} ${r.requestedDelegate}`,
    used: r.delegate ?? '-',
    'refresh/s': r.seconds ? r.refreshesPerSec : '-',
    'render/s': r.seconds ? r.rendersPerSec : '-',
    'hand/s': r.seconds ? r.handFramesPerSec : '-',
    'infer ms p50/95': pair(r.inferenceMs),
    'latency ms p50/95': pair(r.latencyMs),
    'wrap ms p50/95': pair(r.wrapMs),
    'max longtask': r.seconds ? r.maxLongTaskMs : '-',
    'max gap ms': r.seconds ? r.maxFrameGapMs : '-',
    hands:
      r.handsDetected === null || r.handsDetected === undefined
        ? '-'
        : `${Math.round(100 * r.handsDetected)}%`,
    errors: r.errors?.length ?? 0,
  }));
  const cols = Object.keys(rows[0]);
  const width = cols.map((c) => Math.max(c.length, ...rows.map((r) => String(r[c]).length)));
  const line = (cells) => cells.map((c, i) => String(c).padEnd(width[i])).join('  ');
  return [
    line(cols),
    line(width.map((w) => '-'.repeat(w))),
    ...rows.map((r) => line(cols.map((c) => r[c]))),
  ].join('\n');
}

const opts = parseArgs(process.argv.slice(2));
const clip = await clipToFakeCamera(opts.video);

const server = await createServer({
  logLevel: 'error',
  server: { port: 5190, strictPort: false, forwardConsole: false },
});
await server.listen();
const baseUrl = server.resolvedUrls.local[0];
console.log(
  `Bench page at ${baseUrl}bench/tracking.html, ${opts.headed ? 'headed (real GPU)' : 'headless'}, ` +
    `${WARMUP_SECONDS} s warm-up + ${opts.seconds} s measured per run`,
);

const results = [];
try {
  for (const variant of VARIANTS)
    for (const delegate of DELEGATES)
      results.push(await runOne(baseUrl, clip.mjpeg, opts, variant, delegate));
  const winner = pickWinner(results);
  if (winner) {
    console.log(`GPU-first-then-CPU fallback for the best GPU run, ${winner}:`);
    results.push(await runOne(baseUrl, clip.mjpeg, opts, winner, 'auto'));
  } else console.log('No GPU run worked, so no fallback run.');
} finally {
  await server.close();
}

console.log(`\n${table(results)}\n`);
console.log(
  'infer: time in detectForVideo. latency: camera frame captured → result on the main thread.',
);
console.log('wrap: main-thread createImageBitmap / new VideoFrame. hands: results with ≥1 hand.\n');
const renderers = new Set(
  results.flatMap((r) => [r.pageRenderer, r.inferenceRenderer]).filter(Boolean),
);
for (const r of renderers) console.log(`WebGL renderer: ${r}`);
for (const r of results)
  for (const e of [
    ...(r.gpuError ? [`GPU failed, fell back to CPU: ${r.gpuError}`] : []),
    ...(r.errors ?? []),
  ])
    console.log(`${r.variant} ${r.requestedDelegate}: ${e}`);

fs.mkdirSync(path.dirname(OUT), { recursive: true });
const report = {
  date: new Date().toISOString(),
  headed: opts.headed,
  clip: { frames: clip.frames, size: clip.size, seconds: clip.seconds },
  warmupSeconds: WARMUP_SECONDS,
  seconds: opts.seconds,
  browser: chromium.name(),
  runs: results,
};
fs.writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n');
console.log(`\nWrote ${OUT}`);
process.exit(results.slice(0, 6).some((r) => r.ok) ? 0 : 1);
