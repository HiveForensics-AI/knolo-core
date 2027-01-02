import test from 'node:test';
import assert from 'node:assert/strict';
import { DurableKnowledgeImageStoreV5 } from '../dist/knowledge_store_v5.node.js';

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

test('DurableKnowledgeImageStoreV5 rejects prototype-stripped WeakRef and FinalizationRegistry', () => {
  assert.throws(() => new DurableKnowledgeImageStoreV5(makeStrippedWeakRef()));
  assert.throws(() => new DurableKnowledgeImageStoreV5(makeStrippedFinalizationRegistry()));
});
