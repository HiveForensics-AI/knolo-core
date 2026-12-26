import test from 'node:test';
import assert from 'node:assert/strict';
import { authorityEnvelopePayloadV1 } from '../dist/index.js';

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

test('authorityEnvelopePayloadV1 rejects prototype-stripped WeakRef and FinalizationRegistry', () => {
  assert.throws(() => authorityEnvelopePayloadV1(makeStrippedWeakRef()));
  assert.throws(() => authorityEnvelopePayloadV1(makeStrippedFinalizationRegistry()));
});
