import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

test('knolo-tools sorts evicted audit receipts by deterministic code units', () => {
  const src = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8');
  assert.equal(src.includes('.localeCompare('), false);
});