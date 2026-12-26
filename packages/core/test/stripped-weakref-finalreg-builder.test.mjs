import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPack } from '../dist/index.js';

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

test('buildPack rejects prototype-stripped WeakRef and FinalizationRegistry', () => {
  assert.throws(() => buildPack(makeStrippedWeakRef()));
  assert.throws(() => buildPack(makeStrippedFinalizationRegistry()));
});
