import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { validateKarPlan } from '../dist/experimental/kar/index.js';

test('validateKarPlan rejects prototype-stripped WeakRef, FinalizationRegistry, Symbol, and BigInt wrappers', () => {
  const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), Object.prototype);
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
  const strippedSym = Object.setPrototypeOf(Object(Symbol('s')), Object.prototype);
  const strippedBigInt = Object.setPrototypeOf(Object(1n), Object.prototype);

  for (const exotic of [
    strippedWeakRef,
    crossWeakRef,
    strippedReg,
    crossReg,
    strippedSym,
    strippedBigInt,
  ]) {
    const res = validateKarPlan(exotic);
    assert.equal(res.ok, false);
  }
});
