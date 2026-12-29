import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { KiteError, resolveKiteBounds } from '../dist/kite/index.js';

function reparentBounds(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, { maxGraphNodes: 32 });
  return obj;
}

test('resolveKiteBounds rejects prototype-stripped WeakRef, FinalizationRegistry, and boxed Symbol/BigInt', () => {
  const candidates = [
    reparentBounds(new WeakRef({}), Object.prototype),
    reparentBounds(new WeakRef({}), null),
    reparentBounds(vm.runInNewContext('new WeakRef({})'), Object.prototype),
    reparentBounds(new FinalizationRegistry(() => {}), Object.prototype),
    reparentBounds(new FinalizationRegistry(() => {}), null),
    reparentBounds(
      vm.runInNewContext('new FinalizationRegistry(() => {})'),
      Object.prototype
    ),
    reparentBounds(Object(Symbol('k')), Object.prototype),
    reparentBounds(Object(Symbol('k')), null),
    reparentBounds(Object(1n), Object.prototype),
    reparentBounds(Object(1n), null),
  ];
  for (const bounds of candidates) {
    assert.throws(
      () => resolveKiteBounds(bounds),
      (err) =>
        err instanceof KiteError &&
        err.code === 'BOUND_EXCEEDED' &&
        err.path === 'bounds'
    );
  }
});
