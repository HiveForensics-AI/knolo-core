import test from 'node:test';
import assert from 'node:assert/strict';
import { floorMicros } from '../dist/cover.js';

test('floorMicros rejects non-string values and post-scaling safe integer overflows', () => {
  assert.equal(floorMicros('0'), 0);
  assert.equal(floorMicros('1.25'), 1_250_000);
  assert.equal(floorMicros('9007199254.740991'), 9_007_199_254_740_991);
  assert.equal(floorMicros('9007199254.740992'), null);
  assert.equal(floorMicros('9007199254740991'), null);
  assert.equal(floorMicros(null), null);
  assert.equal(floorMicros(1), null);
});
