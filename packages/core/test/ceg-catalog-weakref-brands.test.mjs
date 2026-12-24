import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { resolveEvidenceSelector } from '../dist/experimental/kar/authoring/catalog.js';

test('resolveEvidenceSelector rejects prototype-stripped WeakRef, FinalizationRegistry, Symbol, and BigInt wrappers', () => {
  const catalog = {
    objects: [{ id: 'obj-1', kind: 'chunk', meta: {}, text: 'sample' }],
    stateRoot: 'sha256-' + '0'.repeat(64),
    objectRoot: 'sha256-' + '0'.repeat(64),
    commitDigest: 'sha256-' + '0'.repeat(64),
    knowledgeRoot: 'sha256-' + '0'.repeat(64),
  };
  const strippedWeakRef = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
    { objectId: 'obj-1' }
  );
  const crossWeakRef = Object.assign(
    vm.runInNewContext('Object.setPrototypeOf(new WeakRef({}), Object.prototype)'),
    { objectId: 'obj-1' }
  );
  const strippedReg = Object.assign(
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), Object.prototype),
    { objectId: 'obj-1' }
  );
  const crossReg = Object.assign(
    vm.runInNewContext(
      'Object.setPrototypeOf(new FinalizationRegistry(() => {}), Object.prototype)'
    ),
    { objectId: 'obj-1' }
  );
  const strippedSym = Object.assign(
    Object.setPrototypeOf(Object(Symbol('s')), Object.prototype),
    { objectId: 'obj-1' }
  );
  const strippedBigInt = Object.assign(
    Object.setPrototypeOf(Object(1n), Object.prototype),
    { objectId: 'obj-1' }
  );

  for (const exotic of [
    strippedWeakRef,
    crossWeakRef,
    strippedReg,
    crossReg,
    strippedSym,
    strippedBigInt,
  ]) {
    const res = resolveEvidenceSelector(exotic, catalog, 'selector');
    assert.equal(res.ok, false);
  }

  const valid = resolveEvidenceSelector({ objectId: 'obj-1' }, catalog, 'selector');
  assert.equal(valid.ok, true);
});
