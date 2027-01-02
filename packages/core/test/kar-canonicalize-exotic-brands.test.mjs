import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalize } from '../dist/experimental/kar/canonicalize.js';

test('KAR canonicalize rejects reparented exotic built-in objects', () => {
  assert.equal(canonicalize({ b: 1, a: 2 }), '{"a":2,"b":1}');

  for (const ctor of [
    () => new Date(),
    () => new Map(),
    () => new Set(),
    () => new RegExp('a'),
    () => new Uint8Array([1, 2]),
  ]) {
    const exotic = ctor();
    Object.setPrototypeOf(exotic, Object.prototype);
    assert.throws(() => canonicalize(exotic), TypeError);
  }
});
