import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { cegBindingId } from '../dist/experimental/kar/authoring/ids.js';

test('cegBindingId rejects prototype-stripped WeakRef and FinalizationRegistry inputs', () => {
  const base = {
    nodeId: 'n1',
    evidenceId: 'e1',
    requirements: ['r1'],
    authority: null,
    unauthorized: null,
    validFrom: null,
    validUntil: null,
    provenance: null,
  };
  const strippedWeakRef = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
    base
  );
  const crossWeakRef = Object.assign(
    vm.runInNewContext('Object.setPrototypeOf(new WeakRef({}), Object.prototype)'),
    base
  );
  const strippedReg = Object.assign(
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), Object.prototype),
    base
  );
  const crossReg = Object.assign(
    vm.runInNewContext(
      'Object.setPrototypeOf(new FinalizationRegistry(() => {}), Object.prototype)'
    ),
    base
  );

  for (const exotic of [strippedWeakRef, crossWeakRef, strippedReg, crossReg]) {
    assert.throws(() => cegBindingId(exotic), TypeError);
  }

  assert.equal(typeof cegBindingId(base), 'string');
});
