import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { planDigestOf } from '../dist/cortex/kar.js';

test('planDigestOf rejects prototype-stripped exotic built-ins including WeakRef and FinalizationRegistry', () => {
  const strippedDate = Object.assign(
    Object.setPrototypeOf(new Date(0), Object.prototype),
    { version: 1 }
  );
  const strippedMap = Object.assign(
    Object.setPrototypeOf(new Map(), Object.prototype),
    { version: 1 }
  );
  const strippedWeakRef = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
    { version: 1 }
  );
  const crossWeakRef = Object.assign(
    vm.runInNewContext('Object.setPrototypeOf(new WeakRef({}), Object.prototype)'),
    { version: 1 }
  );
  const strippedReg = Object.assign(
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), Object.prototype),
    { version: 1 }
  );
  const crossReg = Object.assign(
    vm.runInNewContext(
      'Object.setPrototypeOf(new FinalizationRegistry(() => {}), Object.prototype)'
    ),
    { version: 1 }
  );

  for (const exotic of [
    strippedDate,
    strippedMap,
    strippedWeakRef,
    crossWeakRef,
    strippedReg,
    crossReg,
  ]) {
    assert.throws(() => planDigestOf(exotic), /KAR plan must be a JSON object/i);
    assert.throws(() => planDigestOf({ nested: exotic }), /JSON values/i);
  }

  assert.equal(typeof planDigestOf({ version: 1, ok: true }), 'string');
});
