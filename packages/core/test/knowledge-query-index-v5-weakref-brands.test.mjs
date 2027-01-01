import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createKnowledgeQueryIndexV5,
  verifyKnowledgeQueryIndexV5,
} from '../dist/index.js';

test('V5 query index entrypoints reject prototype-stripped WeakRef and FinalizationRegistry inputs', () => {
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

  for (const exotic of [strippedWeakRef, crossWeakRef, strippedReg, crossReg]) {
    assert.throws(() => createKnowledgeQueryIndexV5(exotic));
    assert.throws(() => verifyKnowledgeQueryIndexV5(exotic, {}));
  }
});
