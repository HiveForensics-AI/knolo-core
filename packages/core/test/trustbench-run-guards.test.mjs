import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const SRC = readFileSync(
  path.resolve(import.meta.dirname, '../../../trustbench/run.mjs'),
  'utf8'
);

test('trustbench run.mjs validates pack file and non-empty query set before overwriting expected output', () => {
  assert.match(SRC, /packStat\.isFile\(\)/);
  assert.match(SRC, /queries\.length === 0/);
});
