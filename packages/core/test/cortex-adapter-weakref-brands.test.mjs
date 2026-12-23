import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { validateSubquestions } from '../dist/cortex/adapter.js';
import { CORTEX_DEFAULT_POLICY, CortexError } from '../dist/cortex/index.js';

function reparent(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, { subquestions: ['what changed'] });
  return obj;
}

test('validateSubquestions rejects prototype-stripped and cross-realm WeakRef and FinalizationRegistry', () => {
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
  for (const payload of candidates) {
    assert.throws(
      () => validateSubquestions(payload, CORTEX_DEFAULT_POLICY),
      (err) => err instanceof CortexError && err.code === 'CORTEX_MODEL_UNBOUND'
    );
  }
});
