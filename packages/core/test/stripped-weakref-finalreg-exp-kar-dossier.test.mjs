import test from 'node:test';
import assert from 'node:assert/strict';
import { karDossierStatusStatement } from '../dist/index.js';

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

test('karDossierStatusStatement rejects prototype-stripped WeakRef and FinalizationRegistry', () => {
  assert.throws(() => karDossierStatusStatement(makeStrippedWeakRef()));
  assert.throws(() => karDossierStatusStatement(makeStrippedFinalizationRegistry()));
});
