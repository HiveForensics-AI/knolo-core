import test from 'node:test';
import assert from 'node:assert/strict';
import { createRetrievalPlan } from '../dist/index.js';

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

test('createRetrievalPlan rejects prototype-stripped WeakRef and FinalizationRegistry', () => {
  assert.throws(() => createRetrievalPlan(makeStrippedWeakRef()));
  assert.throws(() => createRetrievalPlan(makeStrippedFinalizationRegistry()));
});
