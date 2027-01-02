import test from 'node:test';
import assert from 'node:assert/strict';
import { mountPack } from '../dist/pack.node.js';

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

test('mountPack rejects prototype-stripped WeakRef and FinalizationRegistry', () => {
  assert.throws(() => mountPack(makeStrippedWeakRef()));
  assert.throws(() => mountPack(makeStrippedFinalizationRegistry()));
});
