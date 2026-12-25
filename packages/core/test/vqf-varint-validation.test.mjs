import assert from 'node:assert/strict';
import test from 'node:test';
import {
  asU64,
  readUVarint,
  u64ToNumber,
  writeUVarint,
} from '../dist/compression/vqf1/varint.js';

test('readUVarint rejects non-Uint8Array buffers and negative zero offsets', () => {
  for (const bad of [
    'abc',
    [0],
    [NaN],
    null,
    undefined,
    {},
    new ArrayBuffer(4),
  ]) {
    assert.throws(() => readUVarint(bad, 0), /Uint8Array/);
  }
  assert.throws(() => readUVarint(Uint8Array.of(1), -0), /offset/);
  assert.deepEqual(readUVarint(Uint8Array.of(0xac, 0x02), 0), {
    value: 300n,
    nextOffset: 2,
  });
});

test('u64ToNumber rejects non-bigint values and negative zero bounds', () => {
  for (const bad of [null, undefined, false, true, '5', 5, 1.5, NaN, {}]) {
    assert.throws(() => u64ToNumber(bad), RangeError);
  }
  assert.throws(() => u64ToNumber(0n, -0), /bound/);
  assert.equal(u64ToNumber(42n, 100), 42);
});

test('asU64 and writeUVarint reject negative zero and non-array outputs', () => {
  assert.throws(() => asU64(-0), RangeError);
  assert.throws(() => writeUVarint(-0, []), RangeError);
  assert.throws(() => writeUVarint(1, null), /array/i);
  assert.throws(() => writeUVarint(1, {}), /array/i);
  assert.equal(asU64(0), 0n);
});
