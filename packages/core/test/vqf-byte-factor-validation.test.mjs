import assert from 'node:assert/strict';
import test from 'node:test';
import {
  findLowestByteOffset,
  VqfByteStore,
} from '../dist/compression/vqf1/byte_factor.js';

test('findLowestByteOffset requires Uint8Array inputs and preserves lowest-offset semantics', () => {
  const source = Uint8Array.from([1, 2, 3, 2, 3]);
  const target = Uint8Array.from([2, 3]);

  assert.equal(findLowestByteOffset(source, target), 1);
  assert.equal(findLowestByteOffset(source, new Uint8Array()), 0);
  assert.equal(findLowestByteOffset(source, Uint8Array.from([9])), undefined);

  for (const bad of [null, undefined, '123', [1, 2], {}]) {
    assert.throws(() => findLowestByteOffset(bad, target), TypeError);
    assert.throws(() => findLowestByteOffset(source, bad), TypeError);
  }
});

test('VqfByteStore.build validates iterable, options, own limits/candidateHash, and -0 ordinals', () => {
  const a = Uint8Array.from([1, 2, 3]);
  const b = Uint8Array.from([4, 5]);

  for (const badInput of [null, undefined, 42, {}]) {
    assert.throws(() => VqfByteStore.build(badInput), TypeError);
  }
  for (const badOpts of [null, [], 'strict', 123]) {
    assert.throws(() => VqfByteStore.build([a], badOpts), RangeError);
  }
  assert.throws(() => VqfByteStore.build([a], { maxEntries: -0 }), RangeError);
  assert.throws(() => VqfByteStore.build([a], { maxBytes: -0 }), RangeError);
  assert.throws(
    () => VqfByteStore.build([a], { candidateHash: 'not-a-fn' }),
    TypeError
  );

  // An option from a class or a shared base object must never be skipped.
  for (const name of ['maxEntries', 'maxBytes']) {
    assert.throws(
      () => VqfByteStore.build([a, b, a], Object.create({ [name]: 0 })),
      RangeError
    );
  }
  let inheritedHashCalled = false;
  const store = VqfByteStore.build(
    [a, b, a],
    Object.create({
      candidateHash: () => {
        inheritedHashCalled = true;
        return 'x';
      },
    })
  );
  assert.equal(inheritedHashCalled, true);
  assert.equal(store.count, 2);
  assert.deepEqual(store.blobAt(0), a);
  assert.deepEqual(store.blobAt(1), b);
  assert.throws(() => store.blobAt(-0), RangeError);

  // Own custom candidateHash still works and isolates bytes from mutation.
  const customStore = VqfByteStore.build([a, b, a], {
    candidateHash: (bytes) => {
      bytes[0] = 255;
      return 'constant';
    },
  });
  assert.equal(customStore.count, 2);
  assert.deepEqual(customStore.blobAt(0), a);
  assert.deepEqual(customStore.blobAt(1), b);
});
