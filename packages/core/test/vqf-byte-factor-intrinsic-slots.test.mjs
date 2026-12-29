import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { VqfByteStore } from '../dist/compression/vqf1/byte_factor.js';

test('VqfByteStore.build accepts cross-realm Uint8Array, copies via internal slots, and rejects forged/detached inputs', () => {
  // Cross-realm Uint8Array must be accepted and deduplicated cleanly.
  const crossA = vm.runInNewContext('Uint8Array.from([1, 2, 3])');
  const crossB = vm.runInNewContext('Uint8Array.from([1, 2, 3])');
  assert.equal(crossA instanceof Uint8Array, false);
  const store = VqfByteStore.build([crossA, crossB]);
  assert.equal(store.count, 1);
  assert.deepEqual(store.ordinals, [0, 0]);
  assert.deepEqual([...store.blobAt(0)], [1, 2, 3]);

  // Shadowed length/buffer/Symbol.iterator must not bypass maxBytes or invoke custom iterator.
  const shadowed = Uint8Array.from([10, 20, 30, 40]);
  let iterCalls = 0;
  Object.defineProperty(shadowed, 'length', {
    get() {
      return 0;
    },
  });
  Object.defineProperty(shadowed, 'buffer', {
    get() {
      return new ArrayBuffer(0);
    },
  });
  Object.defineProperty(shadowed, Symbol.iterator, {
    value() {
      iterCalls += 1;
      throw new Error('custom iterator must not be called');
    },
  });
  assert.throws(
    () => VqfByteStore.build([shadowed], { maxBytes: 2 }),
    RangeError
  );
  const okStore = VqfByteStore.build([shadowed], { maxBytes: 10 });
  assert.equal(iterCalls, 0);
  assert.deepEqual([...okStore.blobAt(0)], [10, 20, 30, 40]);

  // Forged Uint8Array prototype and detached Uint8Array must fail closed.
  const forged = Object.create(Uint8Array.prototype);
  assert.equal(forged instanceof Uint8Array, true);
  assert.throws(() => VqfByteStore.build([forged]), RangeError);

  const ab = new ArrayBuffer(4);
  const detached = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(() => VqfByteStore.build([detached]), RangeError);
});
