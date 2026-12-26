import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkBufferLimit,
  VqfByteReader,
} from '../dist/compression/vqf1/byte_reader.js';

test('VqfByteReader validates Uint8Array input and rejects -0 limits and lengths', () => {
  assert.throws(() => checkBufferLimit(-0), RangeError);
  assert.throws(() => new VqfByteReader(new Uint8Array(4), -0), RangeError);
  assert.throws(() => new VqfByteReader([1, 2, 3]), /Uint8Array/i);
  assert.throws(() => new VqfByteReader(new Int8Array([1, 2])), /Uint8Array/i);
  const reader = new VqfByteReader(new Uint8Array([1, 2, 3]));
  assert.throws(() => reader.readBytes(-0), RangeError);
});
