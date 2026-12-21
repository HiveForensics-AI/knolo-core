import assert from 'node:assert/strict';
import test from 'node:test';
import { VqfByteReader } from '../dist/compression/vqf1/byte_reader.js';
import { VqfByteWriter } from '../dist/compression/vqf1/byte_writer.js';
import {
  readIncreasingUIntList,
  writeIncreasingUIntList,
} from '../dist/compression/vqf1/integer_list.js';

test('writeIncreasingUIntList leaves VqfByteWriter intact on validation or capacity error and readIncreasingUIntList validates own options', () => {
  // Duplicate (non-increasing) value must not leave partial bytes in the writer.
  const writer = new VqfByteWriter(64);
  writer.writeByte(0x42);
  assert.throws(
    () => writeIncreasingUIntList([3, 10, 10], writer),
    /strictly increasing/i
  );
  assert.equal(writer.length, 1);
  assert.deepEqual([...writer.finish()], [0x42]);

  // Sparse array must fail without mutating the writer.
  const sparse = [0, , 2];
  assert.throws(() => writeIncreasingUIntList(sparse, writer), /Invalid VQF/);
  assert.equal(writer.length, 1);

  // Writer capacity overflow mid-list must leave prior bytes untouched.
  const tiny = new VqfByteWriter(3);
  tiny.writeByte(0x99);
  assert.throws(() => writeIncreasingUIntList([3, 10, 11], tiny), RangeError);
  assert.equal(tiny.length, 1);
  assert.deepEqual([...tiny.finish()], [0x99]);

  // Valid round-trip still works identically.
  const good = new VqfByteWriter(64);
  writeIncreasingUIntList([0, 5, 19], good);
  const bytes = good.finish();
  assert.deepEqual(
    readIncreasingUIntList(new VqfByteReader(bytes), {
      maxCount: 8,
      maxValue: 32,
    }),
    [0, 5, 19]
  );

  // readIncreasingUIntList rejects null/non-object and prototype-inherited options.
  assert.throws(
    () => readIncreasingUIntList(new VqfByteReader(bytes), null),
    (err) => err instanceof Error && !(err instanceof TypeError)
  );
  assert.throws(
    () =>
      readIncreasingUIntList(
        new VqfByteReader(bytes),
        Object.create({ maxCount: 8, maxValue: 32 })
      ),
    RangeError
  );
});
