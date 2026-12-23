import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { createCortex } from '../dist/index.js';

function reparent(value, proto, props) {
  Object.setPrototypeOf(value, proto);
  return Object.assign(value, props);
}

test('createCortex rejects prototype-stripped and cross-realm WeakRef and FinalizationRegistry options', () => {
  const exotics = [
    reparent(new WeakRef({}), Object.prototype, { actor: 'alice' }),
    reparent(new WeakRef({}), null, { actor: 'alice' }),
    reparent(new FinalizationRegistry(() => {}), Object.prototype, {
      actor: 'alice',
    }),
    reparent(new FinalizationRegistry(() => {}), null, { actor: 'alice' }),
    Object.assign(
      vm.runInNewContext('Object.setPrototypeOf(new WeakRef({}), null)'),
      { actor: 'alice' }
    ),
    Object.assign(
      vm.runInNewContext(
        'Object.setPrototypeOf(new FinalizationRegistry(() => {}), null)'
      ),
      { actor: 'alice' }
    ),
  ];
  for (const exotic of exotics) {
    assert.throws(
      () => createCortex(exotic),
      /options must be a plain object/i
    );
  }
});
