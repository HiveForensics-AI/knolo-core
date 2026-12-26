import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const SRC = readFileSync(path.resolve(import.meta.dirname, 'canister.ts'), 'utf8');

test('icp canister.ts safely formats non-stringifiable errors and guards hostname', () => {
  assert.match(SRC, /typeof error === 'symbol'/);
  assert.match(SRC, /return 'Unknown error'/);
  assert.match(SRC, /typeof locationLike\.hostname === 'string'/);
});
