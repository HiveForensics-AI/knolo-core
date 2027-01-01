import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { createCompositionRecord } from '../dist/composition/index.js';

function reparent(value, proto, props) {
  Object.setPrototypeOf(value, proto);
  return Object.assign(value, props);
}

test('createCompositionRecord rejects prototype-stripped WeakRef, FinalizationRegistry, Promise, and boxed Symbol/BigInt', () => {
  const img = createKnowledgeImageV5({
    actor: 'brand-test',
    sequence: 1,
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode('payload'), meta: {} },
    ],
  });
  const baseProps = {
    availability: 'material',
    members: [{ alias: 'doc', kind: 'v5-image', bytes: img.bytes }],
  };
  const exotics = [
    reparent(new WeakRef({}), Object.prototype, baseProps),
    reparent(new WeakRef({}), null, baseProps),
    reparent(new FinalizationRegistry(() => {}), Object.prototype, baseProps),
    reparent(new FinalizationRegistry(() => {}), null, baseProps),
    reparent(Promise.resolve(), Object.prototype, baseProps),
    reparent(Object(Symbol('s')), null, baseProps),
    reparent(Object(1n), null, baseProps),
    Object.assign(
      vm.runInNewContext('Object.setPrototypeOf(new WeakRef({}), null)'),
      baseProps
    ),
  ];
  for (const exotic of exotics) {
    assert.throws(
      () => createCompositionRecord(exotic),
      /Composition input must be an object/
    );
  }
});
