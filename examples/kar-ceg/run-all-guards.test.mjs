import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const SRC = readFileSync(path.resolve(import.meta.dirname, 'run-all.mjs'), 'utf8');

test('kar-ceg run-all.mjs checks spawnSync error and signal termination', () => {
  assert.match(SRC, /if \(result\.error\)/);
  assert.match(SRC, /result\.signal/);
});
