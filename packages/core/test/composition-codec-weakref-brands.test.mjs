import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { isRecord } from '../dist/composition/codec.js';

test('composition codec isRecord rejects prototype-stripped Promise, WeakRef, FinalizationRegistry, and Error', () => {
  const strippedPromise = Object.setPrototypeOf(
    Promise.resolve(),
    Object.prototype
  );
  const strippedWeakRef = Object.setPrototypeOf(
    new WeakRef({}),
    Object.prototype
  );
  const crossWeakRef = vm.runInNewContext(
    'Object.setPrototypeOf(new WeakRef({}), Object.prototype)'
  );
  const strippedReg = Object.setPrototypeOf(
    new FinalizationRegistry(() => {}),
    Object.prototype
  );
  const crossReg = vm.runInNewContext(
    'Object.setPrototypeOf(new FinalizationRegistry(() => {}), Object.prototype)'
  );
  const strippedError = Object.setPrototypeOf(
    new Error('boom'),
    Object.prototype
  );

  for (const exotic of [
    strippedPromise,
    strippedWeakRef,
    crossWeakRef,
    strippedReg,
    crossReg,
    strippedError,
  ]) {
    assert.equal(isRecord(exotic), false);
  }

  assert.equal(isRecord({ ok: true }), true);
  assert.equal(isRecord(Object.create(null)), true);
});
