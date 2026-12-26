import assert from 'node:assert/strict';
import test from 'node:test';
import { VqfByteReader } from '../dist/compression/vqf1/byte_reader.js';
import { VqfByteWriter } from '../dist/compression/vqf1/byte_writer.js';
import {
  readIncreasingUIntList,
  writeIncreasingUIntList,
} from '../dist/compression/vqf1/integer_list.js';

test('VQF integer list rejects -0 values/limits, sparse arrays, and null options', () => {
  const writer = new VqfByteWriter();
  assert.throws(() => writeIncreasingUIntList([-0], writer), RangeError);

  const sparse = new Array(2);
  sparse[1] = 5;
  assert.throws(
    () => writeIncreasingUIntList(sparse, new VqfByteWriter()),
    RangeError
  );

  const okWriter = new VqfByteWriter();
  writeIncreasingUIntList([0, 3, 10], okWriter);
  const bytes = okWriter.finish();
  assert.deepEqual(
    readIncreasingUIntList(new VqfByteReader(bytes), {
      maxCount: 10,
      maxValue: 100,
    }),
    [0, 3, 10]
  );

  assert.throws(
    () => readIncreasingUIntList(new VqfByteReader(bytes), null),
    RangeError
  );
  assert.throws(
    () =>
      readIncreasingUIntList(new VqfByteReader(bytes), {
        maxCount: -0,
        maxValue: 100,
      }),
    RangeError
  );
  assert.throws(
    () =>
      readIncreasingUIntList(new VqfByteReader(bytes), {
        maxCount: 10,
        maxValue: -0,
      }),
    RangeError
  );
});
