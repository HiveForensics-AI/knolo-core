import assert from 'node:assert/strict';
import test from 'node:test';
import { VqfByteReader } from '../dist/compression/vqf1/byte_reader.js';
import { VqfByteWriter } from '../dist/compression/vqf1/byte_writer.js';
import {
  readIncreasingUIntList,
  writeIncreasingUIntList,
} from '../dist/compression/vqf1/integer_list.js';

test('writeIncreasingUIntList leaves VqfByteWriter untouched on validation and capacity errors', () => {
  const writer = new VqfByteWriter(64);
  writer.writeByte(0x42);

  const sparse = [1, , 3];
  const badCases = [
    [[1, 5, 3], /strictly increasing/],
    [[1, 5, 5], /strictly increasing/],
    [[1, -2], /Invalid VQF integer list value/],
    [[1, 2.5], /Invalid VQF integer list value/],
    [[1, Number.NaN], /Invalid VQF integer list value/],
    [[-0, 1], /Invalid VQF integer list value/],
    [sparse, /Invalid VQF integer list value/],
    [[Number.MAX_SAFE_INTEGER], /first value overflows/],
  ];

  for (const [values, pattern] of badCases) {
    assert.throws(() => writeIncreasingUIntList(values, writer), pattern);
    assert.equal(writer.length, 1);
    assert.deepEqual(writer.finish(), Uint8Array.of(0x42));
  }

  const tinyWriter = new VqfByteWriter(3);
  tinyWriter.writeByte(0x7f);
  assert.throws(
    () => writeIncreasingUIntList([10, 20, 30], tinyWriter),
    /byte buffer limit/
  );
  assert.equal(tinyWriter.length, 1);
  assert.deepEqual(tinyWriter.finish(), Uint8Array.of(0x7f));
});

test('writeIncreasingUIntList still round-trips valid strictly increasing lists identically', () => {
  const lists = [
    [],
    [0],
    [0, 1, 128, 16384, Number.MAX_SAFE_INTEGER],
    [42, 100, 1000],
  ];
  for (const input of lists) {
    const writer = new VqfByteWriter(128);
    writeIncreasingUIntList(input, writer);
    const reader = new VqfByteReader(writer.finish());
    const decoded = readIncreasingUIntList(reader, {
      maxCount: 16,
      maxValue: Number.MAX_SAFE_INTEGER,
    });
    reader.assertFinished();
    assert.deepEqual(decoded, input);
  }
});
