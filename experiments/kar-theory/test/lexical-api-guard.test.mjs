import assert from 'node:assert/strict';
import test from 'node:test';

import { createRanker } from '../src/lexical.mjs';

test('createRanker rejects null/array api and missing required functions', () => {
  assert.throws(() => createRanker(null), /api object/i);
  assert.throws(() => createRanker([]), /api object/i);
  assert.throws(() => createRanker({}), /api.tokenize/i);
});
