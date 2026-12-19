import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalize, digest } from '../dist/experimental/kar/canonicalize.js';

test('KAR canonicalize and digest reject non-plain objects and boxed primitives instead of colliding with {}', () => {
  const rejected = [
    new Date(0),
    new Date(9_000_000_000),
    new Map([['a', 1]]),
    new Set([1]),
    /abc/,
    new Uint8Array([1, 2]),
    new Error('boom'),
    new Number(42),
    new String('hi'),
    new Boolean(true),
    Object(1n),
    Object(Symbol('x')),
    Object.create({ inherited: 1 }),
  ];

  for (const bad of rejected) {
    assert.throws(() => canonicalize(bad), {
      name: 'TypeError',
      message: /Unsupported non-JSON object/,
    });
    assert.throws(() => digest({ nested: bad }), {
      name: 'TypeError',
      message: /Unsupported non-JSON object/,
    });
    assert.throws(() => canonicalize([bad]), {
      name: 'TypeError',
      message: /Unsupported non-JSON object/,
    });
  }
});

test('KAR canonicalize and digest reject non-finite numbers instead of collapsing to null', () => {
  for (const bad of [NaN, Infinity, -Infinity]) {
    assert.throws(() => canonicalize(bad), {
      name: 'TypeError',
      message: /Unsupported non-finite number/,
    });
    assert.throws(() => digest({ score: bad }), {
      name: 'TypeError',
      message: /Unsupported non-finite number/,
    });
    assert.throws(() => canonicalize([1, bad]), {
      name: 'TypeError',
      message: /Unsupported non-finite number/,
    });
  }

  // Valid plain objects (including null-prototype), finite numbers, -0, undefined, and sparse arrays remain unchanged.
  const nullProto = Object.create(null);
  nullProto.b = 1;
  nullProto.a = -0;
  assert.equal(canonicalize(nullProto), '{"a":0,"b":1}');
  assert.equal(canonicalize({ a: undefined }), '{"a":null}');
  // eslint-disable-next-line no-sparse-arrays
  assert.equal(canonicalize([1, , 3]), '[1,null,3]');
});
