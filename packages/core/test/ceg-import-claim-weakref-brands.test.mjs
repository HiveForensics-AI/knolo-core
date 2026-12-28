import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { importClaimGraph } from '../dist/experimental/kar/authoring/import-claim.js';

test('importClaimGraph rejects prototype-stripped WeakRef, FinalizationRegistry, Symbol, and BigInt wrappers', () => {
  const validBase = { version: 1, nodes: [], edges: [] };
  const strippedWeakRef = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
    validBase
  );
  const crossWeakRef = Object.assign(
    vm.runInNewContext('Object.setPrototypeOf(new WeakRef({}), Object.prototype)'),
    validBase
  );
  const strippedReg = Object.assign(
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), Object.prototype),
    validBase
  );
  const crossReg = Object.assign(
    vm.runInNewContext(
      'Object.setPrototypeOf(new FinalizationRegistry(() => {}), Object.prototype)'
    ),
    validBase
  );
  const strippedSym = Object.assign(
    Object.setPrototypeOf(Object(Symbol('s')), Object.prototype),
    validBase
  );
  const strippedBigInt = Object.assign(
    Object.setPrototypeOf(Object(1n), Object.prototype),
    validBase
  );

  for (const exotic of [
    strippedWeakRef,
    crossWeakRef,
    strippedReg,
    crossReg,
    strippedSym,
    strippedBigInt,
  ]) {
    const res = importClaimGraph({ claim: exotic, mapping: {} });
    assert.equal(res.ok, false);
    const res2 = importClaimGraph({ claim: validBase, mapping: exotic });
    assert.equal(res2.ok, false);
  }
});
