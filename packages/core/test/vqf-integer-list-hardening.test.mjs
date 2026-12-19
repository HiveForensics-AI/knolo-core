import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { VqfByteReader } from '../dist/compression/vqf1/byte_reader.js';
import { VqfByteWriter } from '../dist/compression/vqf1/byte_writer.js';
import {
  readIncreasingUIntList,
  writeIncreasingUIntList,
} from '../dist/compression/vqf1/integer_list.js';

test('writeIncreasingUIntList is atomic and leaves writer untouched on invalid input', () => {
  const cases = [
    [[5, 3], /strictly increasing/],
    [[4, 4], /strictly increasing/],
    [[0, -1], RangeError],
    [[1, , 3], RangeError],
    [[Number.MAX_SAFE_INTEGER], /overflows/],
    [[-0], RangeError],
    [[0, Number.MAX_SAFE_INTEGER + 1], RangeError],
    [[1.5], RangeError],
    [[Number.NaN], RangeError],
  ];
  for (const [values, expected] of cases) {
    const writer = new VqfByteWriter();
    assert.throws(() => writeIncreasingUIntList(values, writer), expected);
    assert.equal(writer.length, 0);
  }
  const writer = new VqfByteWriter();
  assert.throws(() => writeIncreasingUIntList('123', writer), /integer list/);
  assert.equal(writer.length, 0);
  assert.throws(() => writeIncreasingUIntList([1, 2], null), TypeError);

  const tinyWriter = new VqfByteWriter(2);
  assert.throws(() => writeIncreasingUIntList([0, 1], tinyWriter), RangeError);
  assert.equal(tinyWriter.length, 0);

  const prefilled = new VqfByteWriter(4);
  prefilled.writeBytes(Uint8Array.of(0xaa, 0xbb));
  assert.throws(() => writeIncreasingUIntList([5, 3], prefilled), /increasing/);
  assert.deepEqual(prefilled.finish(), Uint8Array.of(0xaa, 0xbb));
  assert.throws(() => writeIncreasingUIntList([0, 1], prefilled), RangeError);
  assert.deepEqual(prefilled.finish(), Uint8Array.of(0xaa, 0xbb));
});

test('writeIncreasingUIntList snapshots getter-backed elements once (no TOCTOU)', () => {
  let reads = 0;
  const values = [];
  Object.defineProperty(values, 0, {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? 5 : 99;
    },
  });
  const writer = new VqfByteWriter();
  writeIncreasingUIntList(values, writer);
  const reader = new VqfByteReader(writer.finish());
  assert.deepEqual(
    readIncreasingUIntList(reader, { maxCount: 10, maxValue: 200 }),
    [5]
  );
  assert.equal(reads, 1);
});

test('readIncreasingUIntList guards reader, options, negative zero, and revoked Proxies', () => {
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  for (const badReader of [null, undefined, {}, 'abc']) {
    assert.throws(
      () => readIncreasingUIntList(badReader, { maxCount: 1, maxValue: 1 }),
      TypeError
    );
  }
  for (const badOpts of [null, undefined, [], 'x', 42, revoked]) {
    const reader = new VqfByteReader(Uint8Array.of(0));
    assert.throws(() => readIncreasingUIntList(reader, badOpts), TypeError);
  }
  for (const badBounds of [
    { maxCount: -0, maxValue: 10 },
    { maxCount: 10, maxValue: -0 },
    { maxCount: -1, maxValue: 10 },
    { maxCount: 10, maxValue: -1 },
    { maxCount: 1.5, maxValue: 10 },
    { maxCount: 10, maxValue: Number.NaN },
  ]) {
    const reader = new VqfByteReader(Uint8Array.of(0));
    assert.throws(() => readIncreasingUIntList(reader, badBounds), RangeError);
  }
});

test('readIncreasingUIntList reads option getters once and preserves class and cross-realm options', () => {
  let countReads = 0;
  let valueReads = 0;
  const getterOpts = {
    get maxCount() {
      countReads += 1;
      return 5;
    },
    get maxValue() {
      valueReads += 1;
      return 100;
    },
  };
  class LimitOptions {
    constructor(maxCount, maxValue) {
      this.maxCount = maxCount;
      this.maxValue = maxValue;
    }
  }
  const writer = new VqfByteWriter();
  writeIncreasingUIntList([0, 7, 42], writer);
  const encoded = writer.finish();

  assert.deepEqual(
    readIncreasingUIntList(new VqfByteReader(encoded), getterOpts),
    [0, 7, 42]
  );
  assert.equal(countReads, 1);
  assert.equal(valueReads, 1);

  assert.deepEqual(
    readIncreasingUIntList(
      new VqfByteReader(encoded),
      new LimitOptions(5, 100)
    ),
    [0, 7, 42]
  );
  const realmOpts = vm.runInNewContext('({ maxCount: 5, maxValue: 100 })');
  assert.deepEqual(
    readIncreasingUIntList(new VqfByteReader(encoded), realmOpts),
    [0, 7, 42]
  );
});
