import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { KiteError, reviewKiteDelta } from '../dist/kite/index.js';

function reparentInput(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, { certificate: {}, delta: {}, next: {} });
  return obj;
}

test('reviewKiteDelta rejects prototype-stripped WeakRef, FinalizationRegistry, and boxed Symbol/BigInt', () => {
  const candidates = [
    reparentInput(new WeakRef({}), Object.prototype),
    reparentInput(new WeakRef({}), null),
    reparentInput(vm.runInNewContext('new WeakRef({})'), Object.prototype),
    reparentInput(new FinalizationRegistry(() => {}), Object.prototype),
    reparentInput(new FinalizationRegistry(() => {}), null),
    reparentInput(
      vm.runInNewContext('new FinalizationRegistry(() => {})'),
      Object.prototype
    ),
    reparentInput(Object(Symbol('d')), Object.prototype),
    reparentInput(Object(Symbol('d')), null),
    reparentInput(Object(2n), Object.prototype),
    reparentInput(Object(2n), null),
  ];
  for (const input of candidates) {
    assert.throws(
      () => reviewKiteDelta(input),
      (err) =>
        err instanceof KiteError &&
        err.code === 'KITE_DELTA_INVALID' &&
        err.path === 'input'
    );
  }
});
