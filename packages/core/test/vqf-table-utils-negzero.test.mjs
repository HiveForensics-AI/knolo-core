import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkOrdinal,
  tableLimits,
} from '../dist/compression/vqf1/table_utils.js';

test('tableLimits and checkOrdinal reject -0, null/array options, and invalid count', () => {
  assert.throws(() => tableLimits(null), RangeError);
  assert.throws(() => tableLimits([]), RangeError);
  assert.throws(() => tableLimits({ maxEntries: -0 }), RangeError);
  assert.throws(() => tableLimits({ maxBytes: -0 }), RangeError);
  assert.deepEqual(tableLimits({ maxEntries: 10, maxBytes: 1024 }), {
    maxEntries: 10,
    maxBytes: 1024,
  });

  assert.throws(() => checkOrdinal(-0, 5), RangeError);
  assert.throws(() => checkOrdinal(0, -0), RangeError);
  assert.throws(() => checkOrdinal(0, Number.NaN), RangeError);
  assert.doesNotThrow(() => checkOrdinal(0, 5));
});
