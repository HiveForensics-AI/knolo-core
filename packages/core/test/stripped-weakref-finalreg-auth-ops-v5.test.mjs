import test from 'node:test';
import assert from 'node:assert/strict';
import { executeKnowledgeAuthorizedOperationV5 } from '../dist/index.js';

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

test('executeKnowledgeAuthorizedOperationV5 rejects prototype-stripped WeakRef and FinalizationRegistry', () => {
  assert.throws(() => executeKnowledgeAuthorizedOperationV5(makeStrippedWeakRef()));
  assert.throws(() => executeKnowledgeAuthorizedOperationV5(makeStrippedFinalizationRegistry()));
});
