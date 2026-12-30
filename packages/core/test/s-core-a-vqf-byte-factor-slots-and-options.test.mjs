import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  VqfByteStore,
  findLowestByteOffset,
} from '../dist/compression/vqf1/byte_factor.js';

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

test('findLowestByteOffset uses intrinsic Uint8Array slots and rejects non-Uint8Array, revoked Proxies, detached, or OOB resizable buffers', () => {
  const crossSource = vm.runInNewContext('new Uint8Array([1, 2, 3, 4])');
  const crossTarget = vm.runInNewContext('new Uint8Array([2, 3])');
  assert.equal(findLowestByteOffset(crossSource, crossTarget), 1);

  const sab = new SharedArrayBuffer(4);
  const sabView = new Uint8Array(sab);
  sabView.set([1, 2, 3, 4]);
  assert.equal(findLowestByteOffset(sabView, new Uint8Array([2, 3])), 1);

  const shadowed = new Uint8Array([1, 2, 3, 4]);
  Object.defineProperty(shadowed, 'length', { value: 0 });
  assert.equal(findLowestByteOffset(shadowed, new Uint8Array([3, 4])), 2);

  const { proxy: revokedBuf, revoke: revokeBuf } = Proxy.revocable(
    new Uint8Array([1]),
    {}
  );
  revokeBuf();
  for (const bad of [
    'abcd',
    [1, 2],
    { length: 0 },
    new Uint16Array([1, 2]),
    revokedBuf,
  ]) {
    assert.throws(
      () => findLowestByteOffset(bad, new Uint8Array()),
      /Uint8Array/
    );
    assert.throws(
      () => findLowestByteOffset(new Uint8Array(), bad),
      /Uint8Array/
    );
  }

  const ab = new ArrayBuffer(4);
  const detached = new Uint8Array(ab);
  detachArrayBuffer(ab);
  assert.throws(
    () => findLowestByteOffset(detached, new Uint8Array()),
    /detached/i
  );
  assert.throws(
    () => findLowestByteOffset(new Uint8Array([1]), detached),
    /detached/i
  );

  const rab = new ArrayBuffer(16, { maxByteLength: 32 });
  const oobView = new Uint8Array(rab, 8, 4);
  rab.resize(4);
  assert.throws(
    () => findLowestByteOffset(oobView, new Uint8Array()),
    /detached|out of bounds/i
  );
  assert.throws(
    () => findLowestByteOffset(new Uint8Array([1]), oobView),
    /detached|out of bounds/i
  );
});

test('VqfByteStore.build rejects exotic options, throwing getters, inherited options, TOCTOU candidateHash reads, and -0 limits/ordinals', () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const rejected = Promise.reject(new Error('silent'));
    rejected.catch(() => {});
    const strippedError = Object.setPrototypeOf(new Error('x'), null);
    const tagSpoofedError = Object.defineProperty(
      Object.setPrototypeOf(new Error('x'), null),
      Symbol.toStringTag,
      { value: 'Object', configurable: true }
    );
    const argsObj = (function () {
      return arguments;
    })();
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    const stickyRe = /abc/g;
    stickyRe.lastIndex = 2;

    for (const badOpts of [
      null,
      [],
      new Date(),
      strippedError,
      tagSpoofedError,
      argsObj,
      revoked.proxy,
      Object.setPrototypeOf(new WeakRef({}), null),
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      Object.setPrototypeOf(rejected, null),
      Object.setPrototypeOf(new URL('https://example.com'), null),
      Object.setPrototypeOf(stickyRe, null),
      Object.setPrototypeOf(new Map().entries(), null),
      Object.setPrototypeOf(new Set().values(), null),
      Object.setPrototypeOf((function* () {})(), null),
      Object.setPrototypeOf([][Symbol.iterator](), null),
      Object.setPrototypeOf(''[Symbol.iterator](), null),
      Object.setPrototypeOf('a'.matchAll(/a/g), null),
      Object.setPrototypeOf(new DOMException('x'), null),
      ...(typeof process?.getBuiltinModule === 'function'
        ? [Object.setPrototypeOf((async function* () {})(), null)]
        : []),
    ]) {
      assert.throws(() => VqfByteStore.build([], badOpts), /plain object/i);
    }
    assert.equal(stickyRe.lastIndex, 2);

    assert.throws(
      () =>
        VqfByteStore.build([], {
          get maxEntries() {
            throw new Error('getter boom');
          },
        }),
      /plain object/i
    );

    // Non-plain prototype chain must be rejected, and inherited keys on a null-rooted prototype must be ignored.
    assert.throws(
      () =>
        VqfByteStore.build(
          [Uint8Array.of(7, 8)],
          Object.create({ maxEntries: 0 })
        ),
      /plain object/i
    );
    const nullRootProto = Object.assign(Object.create(null), {
      maxEntries: 0,
      candidateHash: () => {
        throw new Error('inherited candidateHash must not run');
      },
    });
    const inheritedOpts = Object.create(nullRootProto);
    assert.throws(
      () => VqfByteStore.build([Uint8Array.of(7, 8)], inheritedOpts),
      /plain object/i
    );
    const built = VqfByteStore.build(
      [Uint8Array.of(7, 8)],
      Object.create(null)
    );
    assert.equal(built.count, 1);

    // -0 limits and -0 ordinal must throw RangeError.
    assert.throws(() => VqfByteStore.build([], { maxEntries: -0 }), RangeError);
    assert.throws(() => VqfByteStore.build([], { maxBytes: -0 }), RangeError);
    assert.throws(() => built.blobAt(-0), RangeError);

    // candidateHash must be read exactly once and must return a string.
    let reads = 0;
    const singleReadOpts = {};
    Object.defineProperty(singleReadOpts, 'candidateHash', {
      enumerable: true,
      get() {
        reads += 1;
        return (b) => `len-${b.length}`;
      },
    });
    const store = VqfByteStore.build(
      [Uint8Array.of(1, 2), Uint8Array.of(3, 4)],
      singleReadOpts
    );
    assert.equal(reads, 1);
    assert.equal(store.count, 2);

    assert.throws(
      () => VqfByteStore.build([Uint8Array.of(1)], { candidateHash: 123 }),
      TypeError
    );
    assert.throws(
      () => VqfByteStore.build([Uint8Array.of(1)], { candidateHash: () => 42 }),
      TypeError
    );
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('VqfByteStore.build rejects string/sparse/huge-sparse/mutating/revoked inputs, detached/OOB blobs, and shadowed Uint8Array iterators', () => {
  assert.throws(() => VqfByteStore.build('abc'), TypeError);
  assert.throws(() => VqfByteStore.build(null), TypeError);
  const { proxy: revokedIn, revoke: revokeIn } = Proxy.revocable([], {});
  revokeIn();
  assert.throws(() => VqfByteStore.build(revokedIn), TypeError);

  // Sparse array with local prototype hole leak (no Array.prototype mutation).
  const localProto = Object.create(Array.prototype);
  localProto[1] = Uint8Array.of(9);
  const sparse = Object.setPrototypeOf(
    [Uint8Array.of(1), , Uint8Array.of(2)],
    localProto
  );
  assert.throws(() => VqfByteStore.build(sparse), /dense/i);

  // Huge sparse array rejected in O(1).
  const hugeSparse = [];
  hugeSparse[10_000_000] = Uint8Array.of(1);
  assert.throws(() => VqfByteStore.build(hugeSparse), /dense/i);

  // Single-read Symbol.iterator on custom iterable.
  let iterReads = 0;
  const singleIter = {};
  Object.defineProperty(singleIter, Symbol.iterator, {
    get() {
      iterReads += 1;
      return function* () {
        yield Uint8Array.of(4, 5);
      };
    },
  });
  const iterStore = VqfByteStore.build(singleIter);
  assert.equal(iterReads, 1);
  assert.equal(iterStore.count, 1);

  // Detached and OOB resizable blobs must be rejected.
  const ab = new ArrayBuffer(3);
  const detached = new Uint8Array(ab);
  detachArrayBuffer(ab);
  assert.throws(() => VqfByteStore.build([detached]), RangeError);

  const rab = new ArrayBuffer(16, { maxByteLength: 32 });
  const oob = new Uint8Array(rab, 8, 4);
  rab.resize(4);
  assert.throws(() => VqfByteStore.build([oob]), RangeError);

  // Shadowed Symbol.iterator on Uint8Array must not spoof retained bytes.
  const blob = Uint8Array.of(10, 20, 30);
  Object.defineProperty(blob, Symbol.iterator, {
    value: function* () {
      yield 99;
      yield 99;
      yield 99;
    },
  });
  const store = VqfByteStore.build([blob]);
  assert.deepEqual(store.blobAt(0), Uint8Array.of(10, 20, 30));

  // Cross-realm Uint8Array must be accepted.
  const crossBlob = vm.runInNewContext('new Uint8Array([5, 6, 7])');
  const crossStore = VqfByteStore.build([crossBlob]);
  assert.deepEqual(crossStore.blobAt(0), Uint8Array.of(5, 6, 7));
});
