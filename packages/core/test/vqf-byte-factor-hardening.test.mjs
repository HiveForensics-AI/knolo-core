import assert from 'node:assert/strict';
import test from 'node:test';
import {
  findLowestByteOffset,
  VqfByteStore,
} from '../dist/compression/vqf1/byte_factor.js';

test('findLowestByteOffset and VqfByteStore.build reject non-Uint8Array, non-iterable, and malformed candidateHash inputs', () => {
  assert.throws(() => findLowestByteOffset('abcd', Uint8Array.of(97)), TypeError);
  assert.throws(() => findLowestByteOffset(Uint8Array.of(97), 'a'), TypeError);
  assert.equal(findLowestByteOffset(Uint8Array.of(1, 2, 3), Uint8Array.of(2, 3)), 1);

  for (const bad of [null, undefined, 'abc', 123, {}]) {
    assert.throws(() => VqfByteStore.build(bad), TypeError);
  }
  assert.throws(
    () => VqfByteStore.build([Uint8Array.of(1)], { candidateHash: 'not-a-fn' }),
    TypeError
  );

  const inheritedOpts = Object.create({
    candidateHash() {
      throw new Error('inherited candidateHash must not be called');
    },
  });
  const store = VqfByteStore.build([Uint8Array.of(1, 2)], inheritedOpts);
  assert.equal(store.count, 1);
  assert.deepEqual(store.blobAt(0), Uint8Array.of(1, 2));
});
