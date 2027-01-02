import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';

const BIN = path.resolve(import.meta.dirname, '../bin/knolo-box.mjs');

test('knolo-box.mjs exits cleanly with non-zero status on unknown command', () => {
  const res = spawnSync(process.execPath, [BIN, '--unknown-flag-xyz'], {
    encoding: 'utf8',
  });
  assert.notEqual(res.status, 0);
});
