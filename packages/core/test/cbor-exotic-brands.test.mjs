import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalCbor } from '../dist/cbor.js';

test('canonicalCbor rejects reparented exotic built-in objects', () => {
  assert.ok(canonicalCbor({ a: 1 }).length > 0);

  for (const ctor of [
    () => new Date(),
    () => new Map([['a', 1]]),
    () => new Set([1]),
    () => new RegExp('x'),
    () => new Int32Array(2),
  ]) {
    const exotic = ctor();
    Object.setPrototypeOf(exotic, Object.prototype);
    assert.throws(() => canonicalCbor(exotic));
  }
});
