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

test('findLowestByteOffset uses intrinsic Uint8Array slots and rejects non-Uint8Array or detached buffers', () => {
  const crossSource = vm.runInNewContext('new Uint8Array([1, 2, 3, 4])');
  const crossTarget = vm.runInNewContext('new Uint8Array([2, 3])');
  assert.equal(findLowestByteOffset(crossSource, crossTarget), 1);

  const shadowed = new Uint8Array([1, 2, 3, 4]);
  Object.defineProperty(shadowed, 'length', { value: 0 });
  assert.equal(findLowestByteOffset(shadowed, new Uint8Array([3, 4])), 2);

  for (const bad of ['abcd', [1, 2], { length: 0 }, new Uint16Array([1, 2])]) {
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
});

test('VqfByteStore.build rejects exotic options, inherited options, TOCTOU candidateHash reads, and -0 limits/ordinals', () => {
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

  for (const badOpts of [
    null,
    [],
    new Date(),
    strippedError,
    tagSpoofedError,
    argsObj,
    revoked.proxy,
  ]) {
    assert.throws(() => VqfByteStore.build([], badOpts), /plain object/i);
  }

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
  const built = VqfByteStore.build([Uint8Array.of(7, 8)], Object.create(null));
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
});

test('VqfByteStore.build rejects string/sparse/mutating inputs, detached blobs, and shadowed Uint8Array iterators', () => {
  assert.throws(() => VqfByteStore.build('abc'), TypeError);
  assert.throws(() => VqfByteStore.build(null), TypeError);

  // Sparse array with local prototype hole leak (no Array.prototype mutation).
  const localProto = Object.create(Array.prototype);
  localProto[1] = Uint8Array.of(9);
  const sparse = Object.setPrototypeOf(
    [Uint8Array.of(1), , Uint8Array.of(2)],
    localProto
  );
  assert.throws(() => VqfByteStore.build(sparse), /dense/i);

  // Detached blob must be rejected.
  const ab = new ArrayBuffer(3);
  const detached = new Uint8Array(ab);
  detachArrayBuffer(ab);
  assert.throws(() => VqfByteStore.build([detached]), RangeError);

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
