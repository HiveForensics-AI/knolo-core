import assert from 'node:assert/strict';
import test from 'node:test';

import { VqfByteWriter } from '../dist/compression/vqf1/byte_writer.js';

test('VqfByteWriter rejects -0 fixed-width integers and non-Uint8Array writeBytes inputs', () => {
  const writer = new VqfByteWriter(64);
  assert.throws(() => writer.writeByte(-0), RangeError);
  assert.throws(() => writer.writeUint16LE(-0), RangeError);
  assert.throws(() => writer.writeUint32LE(-0), RangeError);
  assert.throws(() => writer.writeBytes([1, 2]), /Uint8Array/i);
  assert.throws(() => writer.writeBytes(new Int8Array([1, 2])), /Uint8Array/i);
});
