import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyKnowledgeQueryIndexV5 } from '../dist/index.js';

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

test('verifyKnowledgeQueryIndexV5 rejects prototype-stripped WeakRef and FinalizationRegistry', () => {
  assert.throws(() => verifyKnowledgeQueryIndexV5(makeStrippedWeakRef()));
  assert.throws(() => verifyKnowledgeQueryIndexV5(makeStrippedFinalizationRegistry()));
});
