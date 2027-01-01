import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { KnowledgeSyncReplayCacheV1 } from '../dist/index.js';

function reparent(value, proto, props) {
  Object.setPrototypeOf(value, proto);
  return Object.assign(value, props);
}

test('KnowledgeSyncReplayCacheV1 rejects prototype-stripped and cross-realm WeakRef and FinalizationRegistry options', () => {
  const exotics = [
    reparent(new WeakRef({}), Object.prototype, { maxEntries: 10 }),
    reparent(new WeakRef({}), null, { maxEntries: 10 }),
    reparent(new FinalizationRegistry(() => {}), Object.prototype, {
      maxEntries: 10,
    }),
    reparent(new FinalizationRegistry(() => {}), null, { maxEntries: 10 }),
    Object.assign(
      vm.runInNewContext('Object.setPrototypeOf(new WeakRef({}), null)'),
      { maxEntries: 10 }
    ),
    Object.assign(
      vm.runInNewContext(
        'Object.setPrototypeOf(new FinalizationRegistry(() => {}), null)'
      ),
      { maxEntries: 10 }
    ),
  ];
  for (const exotic of exotics) {
    assert.throws(
      () => new KnowledgeSyncReplayCacheV1(exotic),
      /Malformed V5 sync replay cache options/
    );
  }
});
