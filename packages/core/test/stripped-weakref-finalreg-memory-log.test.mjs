import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryLog } from '../dist/index.js';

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

test('createMemoryLog rejects prototype-stripped WeakRef and FinalizationRegistry', () => {
  assert.throws(() => createMemoryLog(makeStrippedWeakRef()));
  assert.throws(() => createMemoryLog(makeStrippedFinalizationRegistry()));
});
