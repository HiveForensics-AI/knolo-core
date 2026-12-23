import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalize, digest } from '../dist/canonicalize.js';

test('canonicalize rejects cycles, excessive depth, sparse arrays, non-finite numbers, and unsupported types', () => {
  const cyc = {};
  cyc.self = cyc;
  assert.throws(() => canonicalize(cyc), /circular/);

  let deep = {};
  for (let i = 0; i < 140; i += 1) deep = { next: deep };
  assert.throws(() => canonicalize(deep), /depth exceeded/);

  const sparseProto = Object.create(Array.prototype);
  sparseProto[1] = 2;
  const sparse = Object.setPrototypeOf([1, , 3], sparseProto);
  assert.throws(() => canonicalize(sparse), /sparse/);

  for (const badNum of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assert.throws(() => canonicalize(badNum), /non-finite/);
  }
  for (const badVal of [1n, Symbol('s'), () => {}]) {
    assert.throws(() => canonicalize(badVal), /unsupported type/);
  }

  assert.equal(canonicalize(-0), '0');
  assert.equal(canonicalize({ b: 1, a: 2 }), '{"a":2,"b":1}');
  assert.match(digest({ a: 1 }), /^sha256-[0-9a-f]{64}$/);
});

test('canonicalize rejects exotic built-ins, prototype-stripped Errors, tag-spoofed Errors, and arguments', () => {
  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  const tagSpoofedError = Object.defineProperty(
    Object.setPrototypeOf(new Error('y'), null),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const protoTagError = Object.setPrototypeOf(
    new Error('z'),
    Object.create(null, { [Symbol.toStringTag]: { value: 'Object' } })
  );
  const argsObj = (function () {
    return arguments;
  })(1, 2);

  for (const exotic of [
    new Date(),
    new Map(),
    new Set(),
    /abc/,
    strippedError,
    tagSpoofedError,
    protoTagError,
    argsObj,
    new Number(5),
    new Uint8Array([1, 2]),
  ]) {
    assert.throws(() => canonicalize(exotic), /non-plain or exotic/);
  }
});
