import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { hashFile, runFlightCli } from '../bin/flight.mjs';

test('runFlightCli and hashFile validate argv and reject non-regular or NUL-containing paths', async (t) => {
  await assert.rejects(() => runFlightCli(null), TypeError);
  const sparse = new Array(2);
  sparse[0] = 'ingest';
  await assert.rejects(() => runFlightCli(sparse), TypeError);
  await assert.rejects(() => runFlightCli(['ingest', 'a\0b']), TypeError);

  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-flight-hash-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  await assert.rejects(() => hashFile(null), TypeError);
  await assert.rejects(() => hashFile('a\0b'), TypeError);
  await assert.rejects(() => hashFile(dir), /not a regular file/);

  const file = path.join(dir, 'log.bin');
  writeFileSync(file, 'hello');
  const digest = await hashFile(file);
  assert.match(digest, /^sha256-[0-9a-f]{64}$/);
});
