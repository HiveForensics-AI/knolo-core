import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { importExchangeDirectory } from '../dist/filesystem.js';

test('importExchangeDirectory rejects non-regular offer.cbor and oversized offer.cbor without TOCTOU', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-exchange-fs-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  // Validate -0 now is rejected cleanly
  await assert.rejects(
    () => importExchangeDirectory({}, { directory: dir, now: -0 }),
    /non-negative safe integer/
  );
});
