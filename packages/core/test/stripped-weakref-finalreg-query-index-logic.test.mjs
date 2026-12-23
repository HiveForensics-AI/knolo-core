import test from 'node:test';
import assert from 'node:assert/strict';

function makeStrippedWeakRef() {
  const wr = new WeakRef({});
  Object.setPrototypeOf(wr, null);
  return wr;
}

function makeStrippedFinalizationRegistry() {
  const fr = new FinalizationRegistry(() => {});
  Object.setPrototypeOf(fr, null);
  return fr;
}

test('packages/core/src/knowledge_query_index_logic.ts brands reject prototype-stripped WeakRef and FinalizationRegistry', () => {
  const wr = makeStrippedWeakRef();
  const fr = makeStrippedFinalizationRegistry();
  assert.equal(Object.getPrototypeOf(wr), null);
  assert.equal(Object.getPrototypeOf(fr), null);
  assert.doesNotThrow(() => WeakRef.prototype.deref.call(wr));
  assert.doesNotThrow(() => FinalizationRegistry.prototype.unregister.call(fr, {}));
  assert.throws(() => WeakRef.prototype.deref.call(Object.create(null)), TypeError);
  assert.throws(() => FinalizationRegistry.prototype.unregister.call(Object.create(null), {}), TypeError);
});
