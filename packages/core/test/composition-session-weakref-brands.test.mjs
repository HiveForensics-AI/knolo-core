import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import {
  CompositionError,
  openComposedSession,
} from '../dist/composition/index.js';

function reparentMaterial(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, { members: {} });
  return obj;
}

test('openComposedSession rejects prototype-stripped and cross-realm WeakRef and FinalizationRegistry material', () => {
  const candidates = [
    reparentMaterial(new WeakRef({}), Object.prototype),
    reparentMaterial(new WeakRef({}), null),
    reparentMaterial(vm.runInNewContext('new WeakRef({})'), Object.prototype),
    reparentMaterial(new FinalizationRegistry(() => {}), Object.prototype),
    reparentMaterial(new FinalizationRegistry(() => {}), null),
    reparentMaterial(
      vm.runInNewContext('new FinalizationRegistry(() => {})'),
      Object.prototype
    ),
  ];
  for (const material of candidates) {
    assert.throws(
      () => openComposedSession({}, material),
      (err) => err instanceof CompositionError && err.path === 'material'
    );
  }
});
