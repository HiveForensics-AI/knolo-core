import assert from 'node:assert/strict';
import test from 'node:test';
import { readUVarint, writeUVarint } from '../dist/compression/vqf1/varint.js';

test('writeUVarint rejects sparse output arrays instead of writing past holes', () => {
  const trailing = [];
  trailing.length = 3;
  assert.throws(() => writeUVarint(1, trailing), TypeError);
  assert.equal(trailing.length, 3);

  const interior = [0x80, , 0x01];
  assert.throws(() => writeUVarint(1, interior), TypeError);
});

test('writeUVarint rejects non-byte output elements before appending', () => {
  for (const bad of [[256], [-1], [1.5], [-0], ['1'], [null]]) {
    assert.throws(() => writeUVarint(1, [...bad]), TypeError);
  }
});

test('writeUVarint still appends to dense byte output', () => {
  const output = [0x80];
  writeUVarint(1, output);
  assert.deepEqual(output, [0x80, 0x01]);

  const fresh = [];
  writeUVarint(300, fresh);
  assert.deepEqual(fresh, [0xac, 0x02]);
  assert.deepEqual(readUVarint(Uint8Array.from(fresh), 0), {
    value: 300n,
    nextOffset: 2,
  });
});
