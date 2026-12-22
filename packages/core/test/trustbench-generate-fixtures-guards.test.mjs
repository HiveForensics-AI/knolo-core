import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const SRC = readFileSync(
  path.resolve(import.meta.dirname, '../../../trustbench/generate-fixtures.mjs'),
  'utf8'
);

test('trustbench generate-fixtures.mjs verifies mounted v3 and v4 packs before writing', () => {
  assert.match(SRC, /mountPack\(\{ src: v3 \}\)/);
  assert.match(SRC, /mountPack\(\{ src: v4 \}\)/);
});
