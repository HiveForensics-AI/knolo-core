import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectKnowledgeStudioManagementV5 } from '../dist/index.js';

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

test('inspectKnowledgeStudioManagementV5 rejects prototype-stripped WeakRef and FinalizationRegistry', () => {
  assert.throws(() => inspectKnowledgeStudioManagementV5(makeStrippedWeakRef()));
  assert.throws(() => inspectKnowledgeStudioManagementV5(makeStrippedFinalizationRegistry()));
});
