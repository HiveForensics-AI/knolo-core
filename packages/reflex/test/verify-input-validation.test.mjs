import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyReflexImageV1 } from '../dist/index.js';

test('verifyReflexImageV1 rejects non-binary inputs fail-fast without allocating', () => {
  const spoofed = {
    length: 100_000_000,
    [Symbol.toStringTag]: 'Uint8Array',
  };
  const invalidInputs = [
    null,
    undefined,
    'not-bytes',
    10_000_000,
    { length: 10_000_000 },
    spoofed,
    new Int32Array(4),
    new Float32Array(4),
    new DataView(new ArrayBuffer(16)),
    [1, 2, 3, 4],
  ];
  for (const bad of invalidInputs) {
    assert.throws(
      () => verifyReflexImageV1(bad),
      /Reflex image input must be a Uint8Array or ArrayBuffer\./
    );
  }
});

test('verifyReflexImageV1 still accepts real Uint8Array, Buffer, and ArrayBuffer inputs', () => {
  for (const validEmpty of [
    new Uint8Array(0),
    Buffer.alloc(0),
    new ArrayBuffer(0),
  ]) {
    assert.throws(() => verifyReflexImageV1(validEmpty), /Invalid V5 image/i);
  }
});
