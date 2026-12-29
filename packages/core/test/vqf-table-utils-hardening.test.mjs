import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { VqfStringTable } from '../dist/compression/vqf1/string_table.js';
import {
  checkOrdinal,
  compareBytes,
  decodeString,
  encodeString,
  tableLimits,
  varintSize,
} from '../dist/compression/vqf1/table_utils.js';

test('tableLimits rejects non-object options, arrays, revoked Proxies, and negative zero bounds', () => {
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  for (const bad of [null, [], 'x', 42, revoked]) {
    assert.throws(() => tableLimits(bad), TypeError);
  }
  assert.throws(() => tableLimits({ maxEntries: -0 }), RangeError);
  assert.throws(() => tableLimits({ maxBytes: -0 }), RangeError);
  assert.throws(() => tableLimits({ maxEntries: Number.NaN }), RangeError);
  assert.throws(() => tableLimits({ maxEntries: 1_000_001 }), RangeError);
  assert.throws(() => tableLimits({ maxBytes: Number.NaN }), RangeError);

  assert.deepEqual(tableLimits(), {
    maxEntries: 1_000_000,
    maxBytes: 64 * 1024 * 1024,
  });
  assert.deepEqual(tableLimits({ maxEntries: 0, maxBytes: 0 }), {
    maxEntries: 0,
    maxBytes: 0,
  });
});

test('tableLimits preserves class instances and cross-realm options including via VqfStringTable.build', () => {
  class CustomLimits {
    constructor(maxEntries, maxBytes) {
      this.maxEntries = maxEntries;
      this.maxBytes = maxBytes;
    }
  }
  const classOpts = new CustomLimits(8, 256);
  const realmOpts = vm.runInNewContext('({ maxEntries: 8, maxBytes: 256 })');

  assert.deepEqual(tableLimits(classOpts), { maxEntries: 8, maxBytes: 256 });
  assert.deepEqual(tableLimits(realmOpts), { maxEntries: 8, maxBytes: 256 });
  const repeated = [
    'alpha-long-value',
    'alpha-long-value',
    'alpha-long-value',
    'beta-long-value',
    'beta-long-value',
    'beta-long-value',
  ];
  assert.equal(VqfStringTable.build(repeated, classOpts).count, 2);
  assert.equal(VqfStringTable.build(repeated, realmOpts).count, 2);
});

test('tableLimits reads option getters once (no TOCTOU)', () => {
  let entriesReads = 0;
  let bytesReads = 0;
  const opts = {
    get maxEntries() {
      entriesReads += 1;
      return 16;
    },
    get maxBytes() {
      bytesReads += 1;
      return 1024;
    },
  };
  assert.deepEqual(tableLimits(opts), { maxEntries: 16, maxBytes: 1024 });
  assert.equal(entriesReads, 1);
  assert.equal(bytesReads, 1);
});

test('varintSize rejects negative, non-integer, negative zero, NaN, Infinity, and unsafe values', () => {
  for (const bad of [
    -1,
    -0,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
    '10',
    null,
  ]) {
    assert.throws(() => varintSize(bad), RangeError);
  }
  assert.equal(varintSize(0), 1);
  assert.equal(varintSize(127), 1);
  assert.equal(varintSize(128), 2);
  assert.equal(varintSize(16_383), 2);
  assert.equal(varintSize(16_384), 3);
  assert.equal(varintSize(Number.MAX_SAFE_INTEGER), 8);
});

test('checkOrdinal rejects negative zero and invalid count bounds', () => {
  assert.throws(() => checkOrdinal(-0, 5), RangeError);
  assert.throws(() => checkOrdinal(0, -0), RangeError);
  assert.throws(() => checkOrdinal(0, 1.5), RangeError);
  assert.throws(() => checkOrdinal(0, Number.POSITIVE_INFINITY), RangeError);
  assert.throws(() => checkOrdinal(0, Number.NaN), RangeError);
  assert.throws(() => checkOrdinal(0, '5'), RangeError);
  assert.throws(() => checkOrdinal(0, 0), RangeError);
  assert.doesNotThrow(() => checkOrdinal(0, 1));
  assert.doesNotThrow(() => checkOrdinal(4, 5));
});

test('encodeString rejects invalid maxBytes limits including NaN, negative, and negative zero', () => {
  for (const bad of [
    Number.NaN,
    Number.POSITIVE_INFINITY,
    -1,
    -0,
    1.5,
    '10',
    null,
    undefined,
  ]) {
    assert.throws(() => encodeString('abc', bad), RangeError);
  }
  assert.throws(() => encodeString('', -1), RangeError);
  assert.throws(() => encodeString(123, 10), /Expected VQF string/);
  assert.deepEqual(encodeString('hi', 2), Uint8Array.of(0x68, 0x69));
  assert.throws(() => encodeString('hi', 1), RangeError);
});

test('compareBytes and decodeString reject non-Uint8Array inputs', () => {
  for (const bad of ['abc', [1, 2], null, undefined, {}, new ArrayBuffer(4)]) {
    assert.throws(() => compareBytes(bad, Uint8Array.of(1)), TypeError);
    assert.throws(() => compareBytes(Uint8Array.of(1), bad), TypeError);
    assert.throws(() => decodeString(bad), TypeError);
  }
  assert.equal(compareBytes(Uint8Array.of(1, 2), Uint8Array.of(1, 3)), -1);
  assert.equal(compareBytes(Uint8Array.of(1, 2), Uint8Array.of(1, 2)), 0);
  assert.equal(decodeString(Uint8Array.of(0x68, 0x69)), 'hi');
});
