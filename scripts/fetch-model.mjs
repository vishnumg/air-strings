// Downloads the MediaPipe hand landmarker model into public/models and checks
// it against a pinned SHA-256. The model is committed to git, so this only
// needs re-running when the pinned version changes.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const SHA256 = 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1';
const OUT = new globalThis.URL('../public/models/hand_landmarker.task', import.meta.url);

const sha = (buf) => createHash('sha256').update(buf).digest('hex');

try {
  if (sha(await readFile(OUT)) === SHA256) {
    console.log('hand_landmarker.task already present and verified');
    process.exit(0);
  }
} catch {
  // not present yet
}

const res = await fetch(URL);
if (!res.ok) throw new Error(`Download failed: ${res.status} ${res.statusText}`);
const buf = Buffer.from(await res.arrayBuffer());
const got = sha(buf);
if (got !== SHA256) throw new Error(`SHA-256 mismatch: expected ${SHA256}, got ${got}`);
await mkdir(dirname(OUT.pathname), { recursive: true });
await writeFile(OUT, buf);
console.log(`Wrote ${OUT.pathname} (${buf.length} bytes, sha256 verified)`);
