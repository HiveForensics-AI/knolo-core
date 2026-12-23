import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { CortexError } from '../dist/cortex/errors.js';
import {
  cloneSnapshotJson,
  createCortexSnapshotCache,
  snapshotCortexJson,
} from '../dist/cortex/snapshot.js';

test('snapshotCortexJson rejects prototype-stripped exotic built-ins, spoofed toStringTag, and arguments', () => {
  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  const tagSpoofedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, {
    value: 'Object',
  });
  const protoTagSpoofedError = Object.setPrototypeOf(
    new Error('x'),
    Object.create(null, { [Symbol.toStringTag]: { value: 'Object' } })
  );
  const argsObj = (function () {
    return arguments;
  })();

  const exotics = [
    strippedError,
    tagSpoofedError,
    protoTagSpoofedError,
    argsObj,
    Object.setPrototypeOf(new Date(), null),
    Object.setPrototypeOf(new Map(), null),
    Object.setPrototypeOf(new Set(), null),
    Object.setPrototypeOf(Promise.resolve(), null),
    Object.setPrototypeOf(new WeakRef({}), null),
    Object.setPrototypeOf(new RegExp('a'), null),
    Object.setPrototypeOf(new Uint8Array(2), null),
    Object.setPrototypeOf(new Number(1), null),
  ];

  for (const exotic of exotics) {
    assert.throws(
      () => snapshotCortexJson(exotic, 'root'),
      (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
    );
    assert.throws(
      () => snapshotCortexJson({ nested: exotic }, 'root'),
      (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
    );
  }

  // Cross-realm plain object continues to work cleanly.
  const crossRealm = vm.runInNewContext('({ a: 1, b: [2, 3] })');
  const snapped = snapshotCortexJson(crossRealm, 'root');
  assert.equal(snapped.a, 1);
  assert.deepEqual(snapped.b, [2, 3]);
});

test('snapshotCortexJson validates maxNodes and cache integrity via intrinsic WeakMap slots', () => {
  const cache = createCortexSnapshotCache();
  for (const badMax of [
    0,
    -0,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    '10',
  ]) {
    assert.throws(
      () => snapshotCortexJson({ a: 1 }, 'root', cache, badMax),
      (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
    );
  }

  const revokedCache = Proxy.revocable({ memo: new WeakMap() }, {});
  revokedCache.revoke();
  const revokedMemo = Proxy.revocable(new WeakMap(), {});
  revokedMemo.revoke();

  for (const badCache of [
    null,
    [],
    {},
    { memo: new Map() },
    { memo: { get() {}, set() {} } },
    Object.create({ memo: new WeakMap() }),
    revokedCache.proxy,
    { memo: revokedMemo.proxy },
  ]) {
    assert.throws(
      () => snapshotCortexJson({ a: 1 }, 'root', badCache),
      (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
    );
  }
});

test('cloneSnapshotJson guards against cycles, excess depth, sparse arrays, and exotic built-ins', () => {
  const cycle = {};
  cycle.self = cycle;
  assert.throws(
    () => cloneSnapshotJson(cycle),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );

  // eslint-disable-next-line no-sparse-arrays
  const sparse = [1, , 3];
  assert.throws(
    () => cloneSnapshotJson(sparse),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );

  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  assert.throws(
    () => cloneSnapshotJson(strippedError),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );

  const revokedVal = Proxy.revocable({ a: 1 }, {});
  revokedVal.revoke();
  assert.throws(
    () => cloneSnapshotJson(revokedVal.proxy),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );

  let deep = { leaf: true };
  for (let i = 0; i < 80; i += 1) deep = { child: deep };
  assert.throws(
    () => cloneSnapshotJson(deep),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
});
