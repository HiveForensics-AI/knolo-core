import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalCbor } from '../dist/index.js';

function makeStrippedWeakRef() {
  const wr = new WeakRef({});
  Object.setPrototypeOf(wr, null);
  return wr;
}

function makeStrippedFinalizationRegistry() {
  const fr = new FinalizationRegistry(() => {});
  Object.setPrototypeOf(fr, null);
  return fr;
}

test('canonicalCbor rejects prototype-stripped WeakRef and FinalizationRegistry', () => {
  assert.throws(() => canonicalCbor(makeStrippedWeakRef()));
  assert.throws(() => canonicalCbor(makeStrippedFinalizationRegistry()));
});
