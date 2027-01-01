import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { createMemoryId, normalizeMemoryInput } from '../dist/index.js';

function reparent(value, proto, props) {
  Object.setPrototypeOf(value, proto);
  return Object.assign(value, props);
}

test('createMemoryId and normalizeMemoryInput reject prototype-stripped Promise, WeakRef, and FinalizationRegistry', () => {
  const props = { kind: 'fact', text: 'hello', ts: 1, actor: 'alice' };
  const p1 = Promise.resolve();
  const p2 = Promise.resolve();
  const exotics = [
    reparent(p1, Object.prototype, props),
    reparent(p2, null, props),
    reparent(new WeakRef({}), Object.prototype, props),
    reparent(new WeakRef({}), null, props),
    reparent(new FinalizationRegistry(() => {}), Object.prototype, props),
    reparent(new FinalizationRegistry(() => {}), null, props),
    Object.assign(
      vm.runInNewContext('Object.setPrototypeOf(new WeakRef({}), null)'),
      props
    ),
    Object.assign(
      vm.runInNewContext(
        'Object.setPrototypeOf(new FinalizationRegistry(() => {}), null)'
      ),
      props
    ),
  ];
  for (const exotic of exotics) {
    assert.throws(
      () => createMemoryId(exotic),
      /Memory id input must be an object/
    );
    assert.throws(
      () => normalizeMemoryInput(exotic),
      /Memory input must be an object/
    );
  }
});
