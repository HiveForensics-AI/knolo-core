import assert from 'node:assert/strict';
import test from 'node:test';
import { floorMicros } from '../dist/cover.js';

test('floorMicros rejects floors whose micros value exceeds the safe integer range', () => {
  assert.equal(floorMicros('9007199254.740993'), null);
});

test('floorMicros still parses small floors', () => {
  assert.equal(floorMicros('0.000001'), 1);
  assert.equal(floorMicros('1.5'), 1500000);
});
