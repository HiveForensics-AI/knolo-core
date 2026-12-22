import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';

const SCRIPT = path.resolve(import.meta.dirname, '../scripts/smoke.mjs');

test('packages/core/scripts/smoke.mjs builds, queries, and verifies receipt cleanly', () => {
  const out = execFileSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
  assert.match(out, /smoke ok/);
});
