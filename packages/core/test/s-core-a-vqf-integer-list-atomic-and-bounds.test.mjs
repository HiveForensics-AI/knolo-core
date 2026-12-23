import assert from 'node:assert/strict';
import test from 'node:test';
import { VqfByteReader } from '../dist/compression/vqf1/byte_reader.js';
import { VqfByteWriter } from '../dist/compression/vqf1/byte_writer.js';
import {
  readIncreasingUIntList,
  writeIncreasingUIntList,
} from '../dist/compression/vqf1/integer_list.js';

test('writeIncreasingUIntList validates atomically before writing and rejects sparse arrays, -0, and mid-read mutation', () => {
  // Invalid trailing entry must leave writer completely untouched.
  const writer = new VqfByteWriter(64);
  writer.writeByte(0xaa);
  assert.throws(
    () => writeIncreasingUIntList([1, 2, 2], writer),
    /strictly increasing/i
  );
  assert.deepEqual(writer.finish(), Uint8Array.of(0xaa));

  // -0 element must throw RangeError and leave writer untouched.
  const wNegZero = new VqfByteWriter(64);
  assert.throws(() => writeIncreasingUIntList([-0], wNegZero), RangeError);
  assert.equal(wNegZero.finish().length, 0);

  // Sparse array with local prototype hole leak (no Array.prototype mutation).
  const localProto = Object.create(Array.prototype);
  localProto[1] = 5;
  const sparse = Object.setPrototypeOf([1, , 10], localProto);
  const wSparse = new VqfByteWriter(64);
  assert.throws(() => writeIncreasingUIntList(sparse, wSparse), RangeError);
  assert.equal(wSparse.finish().length, 0);

  // Mid-iteration length mutation via element getter must abort atomically.
  const mutating = [1, 2];
  Object.defineProperty(mutating, 1, {
    enumerable: true,
    get() {
      mutating.length = 1;
      return 2;
    },
  });
  const wMut = new VqfByteWriter(64);
  assert.throws(() => writeIncreasingUIntList(mutating, wMut), /mutated/i);
  assert.equal(wMut.finish().length, 0);

  // Revoked Proxy array must fail closed.
  const revoked = Proxy.revocable([1, 2], {});
  revoked.revoke();
  assert.throws(
    () => writeIncreasingUIntList(revoked.proxy, new VqfByteWriter(64)),
    /integer list/i
  );
});

test('readIncreasingUIntList requires plain own options, rejects exotic built-ins, and rejects -0 limits', () => {
  const writer = new VqfByteWriter(64);
  writeIncreasingUIntList([0, 3, 9], writer);
  const encoded = writer.finish();

  const strippedError = Object.assign(
    Object.setPrototypeOf(new Error('x'), null),
    {
      maxCount: 10,
      maxValue: 100,
    }
  );
  const tagSpoofedError = Object.defineProperty(
    Object.assign(Object.setPrototypeOf(new Error('x'), null), {
      maxCount: 10,
      maxValue: 100,
    }),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const argsObj = (function () {
    return Object.assign(arguments, { maxCount: 10, maxValue: 100 });
  })();
  const revoked = Proxy.revocable({ maxCount: 10, maxValue: 100 }, {});
  revoked.revoke();

  for (const badOpts of [
    null,
    undefined,
    [],
    new Date(),
    strippedError,
    tagSpoofedError,
    argsObj,
    revoked.proxy,
    Object.create({ maxCount: 10, maxValue: 100 }),
  ]) {
    assert.throws(
      () => readIncreasingUIntList(new VqfByteReader(encoded, 64), badOpts),
      /plain object/i
    );
  }

  // Custom prototype whose parent is null must be rejected as non-plain; null-prototype without own bounds throws RangeError.
  const nullProto = Object.assign(Object.create(null), {
    maxCount: 10,
    maxValue: 100,
  });
  assert.throws(
    () =>
      readIncreasingUIntList(
        new VqfByteReader(encoded, 64),
        Object.create(nullProto)
      ),
    TypeError
  );
  assert.throws(
    () =>
      readIncreasingUIntList(
        new VqfByteReader(encoded, 64),
        Object.create(null)
      ),
    RangeError
  );

  // -0 limits must be rejected explicitly.
  assert.throws(
    () =>
      readIncreasingUIntList(new VqfByteReader(encoded, 64), {
        maxCount: -0,
        maxValue: 100,
      }),
    RangeError
  );
  assert.throws(
    () =>
      readIncreasingUIntList(new VqfByteReader(encoded, 64), {
        maxCount: 10,
        maxValue: -0,
      }),
    RangeError
  );

  // Valid round-trip still works.
  assert.deepEqual(
    readIncreasingUIntList(new VqfByteReader(encoded, 64), {
      maxCount: 10,
      maxValue: 100,
    }),
    [0, 3, 9]
  );
});
