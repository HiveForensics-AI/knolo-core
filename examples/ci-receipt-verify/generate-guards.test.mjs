import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const SRC = readFileSync(path.resolve(import.meta.dirname, 'generate.mjs'), 'utf8');

test('ci-receipt-verify generate.mjs stages export before overwriting query.receipt.json', () => {
  assert.match(SRC, /stagedOutPath/);
  assert.equal(SRC.includes('await rm(outPath'), false);
  assert.match(SRC, /if \(exported\.error\)/);
});
