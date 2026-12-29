import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { validateKarSidecar } from '../dist/experimental/kar/index.js';

function reparentSidecar(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, { version: 1 });
  return obj;
}

test('validateKarSidecar rejects prototype-stripped WeakRef, FinalizationRegistry, and boxed Symbol/BigInt', () => {
  const candidates = [
    reparentSidecar(new WeakRef({}), Object.prototype),
    reparentSidecar(new WeakRef({}), null),
    reparentSidecar(vm.runInNewContext('new WeakRef({})'), Object.prototype),
    reparentSidecar(new FinalizationRegistry(() => {}), Object.prototype),
    reparentSidecar(new FinalizationRegistry(() => {}), null),
    reparentSidecar(
      vm.runInNewContext('new FinalizationRegistry(() => {})'),
      Object.prototype
    ),
    reparentSidecar(Object(Symbol('p')), Object.prototype),
    reparentSidecar(Object(Symbol('p')), null),
    reparentSidecar(Object(1n), Object.prototype),
    reparentSidecar(Object(1n), null),
  ];
  for (const sidecar of candidates) {
    const res = validateKarSidecar(sidecar);
    assert.equal(res.ok, false);
    assert.equal(res.errors[0]?.code, 'KAR_SIDECAR_INVALID');
    assert.match(res.errors[0]?.message ?? '', /must be an object/i);
  }
});
