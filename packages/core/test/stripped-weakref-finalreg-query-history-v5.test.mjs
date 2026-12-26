import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyKnowledgeQueryHistoryV5 } from '../dist/index.js';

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

test('verifyKnowledgeQueryHistoryV5 rejects prototype-stripped WeakRef and FinalizationRegistry', () => {
  assert.throws(() => verifyKnowledgeQueryHistoryV5(makeStrippedWeakRef()));
  assert.throws(() => verifyKnowledgeQueryHistoryV5(makeStrippedFinalizationRegistry()));
});
