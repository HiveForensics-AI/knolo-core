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
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const strippedError = Object.setPrototypeOf(new Error('x'), null);
    const tagSpoofedError = Object.setPrototypeOf(new Error('x'), null);
    Object.defineProperty(tagSpoofedError, Symbol.toStringTag, {
      value: 'Object',
    });
    const protoTagSpoofedError = Object.setPrototypeOf(
      new Error('x'),
      Object.create(null, { [Symbol.toStringTag]: { value: 'Object' } })
    );
    const rejected = Promise.reject(new Error('silent'));
    rejected.catch(() => {});
    const strippedRejectedPromise = Object.setPrototypeOf(rejected, null);
    const stickyRe = /abc/g;
    stickyRe.lastIndex = 2;
    const strippedRe = Object.setPrototypeOf(stickyRe, null);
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
      strippedRejectedPromise,
      Object.setPrototypeOf(new WeakRef({}), null),
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      Object.setPrototypeOf(new URL('https://example.com'), null),
      Object.setPrototypeOf(new URLSearchParams('a=1'), null),
      strippedRe,
      Object.setPrototypeOf(new Uint8Array(2), null),
      Object.setPrototypeOf(new Number(1), null),
    ];

    for (const exotic of exotics) {
      assert.throws(
        () => snapshotCortexJson(exotic, 'root'),
        (err) =>
          err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
      );
      assert.throws(
        () => snapshotCortexJson({ nested: exotic }, 'root'),
        (err) =>
          err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
      );
    }

    assert.equal(stickyRe.lastIndex, 2);

    // Dynamically adding Symbol.toStringTag to a previously cleared plain object must still reject.
    const dynamicTag = { a: 1 };
    assert.equal(snapshotCortexJson(dynamicTag, 'root').a, 1);
    Object.defineProperty(dynamicTag, Symbol.toStringTag, {
      value: 'Object',
      enumerable: true,
      configurable: true,
    });
    assert.throws(
      () => snapshotCortexJson(dynamicTag, 'root'),
      (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
    );
    assert.throws(
      () => cloneSnapshotJson(dynamicTag),
      (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
    );

    // Cross-realm plain object continues to work cleanly.
    const crossRealm = vm.runInNewContext('({ a: 1, b: [2, 3] })');
    const snapped = snapshotCortexJson(crossRealm, 'root');
    assert.equal(snapped.a, 1);
    assert.deepEqual(snapped.b, [2, 3]);
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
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
  const throwingCache = {
    get memo() {
      throw new Error('memo boom');
    },
  };
  const exoticCache = Object.assign(Object.setPrototypeOf(new Date(), null), {
    memo: new WeakMap(),
  });

  for (const badCache of [
    null,
    [],
    {},
    { memo: new Map() },
    { memo: { get() {}, set() {} } },
    Object.create({ memo: new WeakMap() }),
    revokedCache.proxy,
    { memo: revokedMemo.proxy },
    throwingCache,
    exoticCache,
  ]) {
    assert.throws(
      () => snapshotCortexJson({ a: 1 }, 'root', badCache),
      (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
    );
  }
});

test('cloneSnapshotJson guards against cycles, excess depth, sparse arrays, -0, throwing getters, and exotic built-ins', () => {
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

  const hugeSparse = [];
  hugeSparse[10_000_000] = 1;
  assert.throws(
    () => cloneSnapshotJson(hugeSparse),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );

  assert.throws(
    () => cloneSnapshotJson({ x: -0 }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );

  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  const protoTagSpoofedError = Object.setPrototypeOf(
    new Error('x'),
    Object.create(null, { [Symbol.toStringTag]: { value: 'Object' } })
  );
  const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
  const strippedRegistry = Object.setPrototypeOf(
    new FinalizationRegistry(() => {}),
    null
  );
  const strippedUrl = Object.setPrototypeOf(
    new URL('https://example.com'),
    null
  );
  const throwingObj = {
    get a() {
      throw new Error('boom');
    },
  };
  const revokedVal = Proxy.revocable({ a: 1 }, {});
  revokedVal.revoke();

  for (const bad of [
    strippedError,
    protoTagSpoofedError,
    strippedWeakRef,
    strippedRegistry,
    strippedUrl,
    throwingObj,
    revokedVal.proxy,
  ]) {
    assert.throws(
      () => cloneSnapshotJson(bad),
      (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
    );
  }

  let deep = { leaf: true };
  for (let i = 0; i < 80; i += 1) deep = { child: deep };
  assert.throws(
    () => cloneSnapshotJson(deep),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
});
