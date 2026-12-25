import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalize, digest } from '../dist/experimental/kar/canonicalize.js';

test('KAR canonicalize emits valid JSON for sparse arrays and ignores inherited array slots', () => {
  // eslint-disable-next-line no-sparse-arrays
  const sparse = [1, , 3];
  const encoded = canonicalize(sparse);
  assert.equal(encoded, '[1,null,3]');
  assert.deepEqual(JSON.parse(encoded), [1, null, 3]);

  const emptyHoles = new Array(2);
  assert.equal(canonicalize(emptyHoles), '[null,null]');

  Object.defineProperty(Array.prototype, '1', {
    value: 'inherited',
    configurable: true,
    writable: true,
  });
  try {
    // eslint-disable-next-line no-sparse-arrays
    assert.equal(canonicalize(['a', , 'c']), '["a",null,"c"]');
  } finally {
    delete Array.prototype[1];
  }
});

test('KAR canonicalize rejects non-JSON primitives and circular structures instead of emitting invalid JSON', () => {
  assert.throws(() => canonicalize(() => {}), TypeError);
  assert.throws(() => canonicalize(Symbol('x')), TypeError);
  assert.throws(() => canonicalize(1n), TypeError);
  assert.throws(() => canonicalize([() => {}]), TypeError);
  assert.throws(() => canonicalize({ fn: () => {} }), TypeError);
  assert.throws(() => digest(() => {}), TypeError);

  const cycle = { a: 1 };
  cycle.self = cycle;
  assert.throws(() => canonicalize(cycle), /Circular/i);

  const arrCycle = [];
  arrCycle.push(arrCycle);
  assert.throws(() => canonicalize(arrCycle), /Circular/i);

  // Shared non-circular references remain valid
  const shared = { b: 2, a: 1 };
  assert.equal(canonicalize([shared, shared]), '[{"a":1,"b":2},{"a":1,"b":2}]');
});
