import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { blobPath, readBlobFile, writeBytesAtomic } from '../dist/store.js';

test('readBlobFile rejects non-regular files and reads regular blobs cleanly', async (t) => {
  const store = await mkdtemp(path.join(os.tmpdir(), 'knolo-exchange-blob-'));
  t.after(() => rm(store, { recursive: true, force: true }));
  const digestA = 'a'.repeat(64);
  const digestB = 'b'.repeat(64);

  // Directory at blob path must fail closed as not a regular file
  await mkdir(blobPath(store, digestA), { recursive: true });
  await assert.rejects(() => readBlobFile(store, digestA), /must be a regular file/);

  // Regular blob file reads cleanly
  const payload = new Uint8Array([1, 2, 3, 4]);
  await writeBytesAtomic(blobPath(store, digestB), payload);
  const readBack = await readBlobFile(store, digestB);
  assert.deepEqual(readBack, payload);
});
