import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalCbor, decodeCanonicalCbor } from '../dist/index.js';

test('canonicalCbor rejects circular object and array references explicitly', () => {
  const cyclicObj = { a: 1 };
  cyclicObj.self = cyclicObj;
  assert.throws(() => canonicalCbor(cyclicObj), /Circular reference/i);

  const cyclicArr = [1];
  cyclicArr.push(cyclicArr);
  assert.throws(() => canonicalCbor(cyclicArr), /Circular reference/i);

  // Shared non-cyclic DAG references remain valid.
  const shared = { x: 42 };
  const encoded = canonicalCbor({ left: shared, right: shared });
  assert.deepEqual(decodeCanonicalCbor(encoded), {
    left: { x: 42n },
    right: { x: 42n },
  });
});

test('canonicalCbor rejects negative zero (-0) instead of silently encoding as 0', () => {
  assert.throws(() => canonicalCbor(-0), /safe integers/i);
  assert.throws(() => canonicalCbor({ count: -0 }), /safe integers/i);
  assert.throws(() => canonicalCbor([-0]), /safe integers/i);
  assert.deepEqual(decodeCanonicalCbor(canonicalCbor(0)), 0n);
});

test('canonicalCbor snapshots array length and reads getter properties once', () => {
  let reads = 0;
  const obj = {};
  Object.defineProperty(obj, 'k', {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? 'stable' : 'mutated';
    },
  });
  const encoded = canonicalCbor(obj);
  assert.equal(reads, 1);
  assert.deepEqual(decodeCanonicalCbor(encoded), { k: 'stable' });

  const mutating = [1, 2];
  Object.defineProperty(mutating, 0, {
    enumerable: true,
    get() {
      mutating.push(3);
      return 1;
    },
  });
  assert.deepEqual(decodeCanonicalCbor(canonicalCbor(mutating)), [1n, 2n]);
});

test('decodeCanonicalCbor snapshots input bytes upfront before decoding and canonical check', () => {
  const original = canonicalCbor({ a: 1, b: 'ok' });
  const sab = new SharedArrayBuffer(original.byteLength);
  const view = new Uint8Array(sab);
  view.set(original);
  const decoded = decodeCanonicalCbor(view);
  assert.deepEqual(decoded, { a: 1n, b: 'ok' });
});
