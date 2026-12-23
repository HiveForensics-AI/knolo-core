import test from 'node:test';
import assert from 'node:assert/strict';
import { createKnowledgeStudioServiceV5 } from '../dist/knowledge_studio_v5.node.js';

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

test('createKnowledgeStudioServiceV5 rejects prototype-stripped WeakRef and FinalizationRegistry', () => {
  assert.throws(() => createKnowledgeStudioServiceV5(makeStrippedWeakRef()));
  assert.throws(() => createKnowledgeStudioServiceV5(makeStrippedFinalizationRegistry()));
});
