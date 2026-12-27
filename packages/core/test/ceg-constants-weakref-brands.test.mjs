import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { resolveLimits } from '../dist/experimental/kar/authoring/constants.js';

function reparent(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, { maxDepth: 4 });
  return obj;
}

test('resolveLimits rejects prototype-stripped and cross-realm WeakRef and FinalizationRegistry', () => {
  const candidates = [
    reparent(new WeakRef({}), Object.prototype),
    reparent(new WeakRef({}), null),
    reparent(vm.runInNewContext('new WeakRef({})'), Object.prototype),
    reparent(new FinalizationRegistry(() => {}), Object.prototype),
    reparent(new FinalizationRegistry(() => {}), null),
    reparent(
      vm.runInNewContext('new FinalizationRegistry(() => {})'),
      Object.prototype
    ),
  ];
  for (const override of candidates) {
    assert.throws(
      () => resolveLimits(override),
      /CEG limits override must be an object/i
    );
  }
});
