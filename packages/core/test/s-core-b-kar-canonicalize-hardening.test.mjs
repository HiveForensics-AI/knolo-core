import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalize, digest } from '../dist/experimental/kar/canonicalize.js';

test('KAR canonicalize rejects prototype-stripped exotic built-ins, spoofed toStringTag, and arguments', () => {
  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  const tagSpoofedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, {
    value: 'Object',
  });
  const protoTagSpoofedError = Object.setPrototypeOf(
    new Error('x'),
    Object.create(null, { [Symbol.toStringTag]: { value: 'Object' } })
  );
  const argsObj = (function () {
    return arguments;
  })(1, 2);
  const { proxy: revokedProxy, revoke } = Proxy.revocable({ a: 1 }, {});
  revoke();
  const rejected = Promise.reject(new Error('silent'));
  Promise.prototype.then.call(
    rejected,
    () => {},
    () => {}
  );
  const strippedRejectedPromise = Object.setPrototypeOf(rejected, null);

  const exoticList = [
    strippedError,
    tagSpoofedError,
    protoTagSpoofedError,
    argsObj,
    revokedProxy,
    Object.setPrototypeOf(new Date(0), null),
    Object.setPrototypeOf(new Map(), null),
    Object.setPrototypeOf(new Set(), null),
    Object.setPrototypeOf(Promise.resolve(), null),
    strippedRejectedPromise,
    Object.setPrototypeOf(new WeakRef({}), null),
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    Object.setPrototypeOf(new RegExp('a'), null),
    Object.setPrototypeOf(new Uint8Array(2), null),
    Object.setPrototypeOf(new Number(1), null),
    Object.setPrototypeOf(new String('a'), null),
    Object.setPrototypeOf(new Boolean(true), null),
  ];

  for (const exotic of exoticList) {
    assert.throws(() => canonicalize(exotic), {
      name: 'TypeError',
      message: /Unsupported non-JSON object/,
    });
    assert.throws(() => digest({ wrapped: exotic }), {
      name: 'TypeError',
      message: /Unsupported non-JSON object/,
    });
  }

  // Custom prototypes whose parent prototype is null are rejected, while null-prototype records remain supported.
  const customNullParent = Object.assign(Object.create(Object.create(null)), {
    b: 2,
    a: 1,
  });
  assert.throws(() => canonicalize(customNullParent), TypeError);
  const nullProtoObj = Object.assign(Object.create(null), { b: 2, a: 1 });
  assert.equal(canonicalize(nullProtoObj), '{"a":1,"b":2}');
});

test('KAR canonicalize bounds DAG expansion, nesting depth, huge sparse arrays, and mutating array length', () => {
  // Exponential DAG must fail closed quickly.
  let dag = { leaf: 1 };
  for (let i = 0; i < 24; i += 1) {
    dag = { l: dag, r: dag };
  }
  assert.throws(() => canonicalize(dag), {
    name: 'TypeError',
    message: /node budget/,
  });

  // Excess nesting depth throws TypeError instead of RangeError.
  let deep = 1;
  for (let i = 0; i < 150; i += 1) {
    deep = { next: deep };
  }
  assert.throws(() => canonicalize(deep), {
    name: 'TypeError',
    message: /nesting depth/,
  });

  // Huge sparse array fails immediately on node budget.
  assert.throws(() => canonicalize(new Array(10_000_000)), {
    name: 'TypeError',
    message: /node budget/,
  });

  // Mid-traversal array length mutation rejected.
  const mutating = [1];
  Object.defineProperty(mutating, 0, {
    enumerable: true,
    get() {
      mutating.push(2);
      return 1;
    },
  });
  assert.throws(() => canonicalize(mutating), {
    name: 'TypeError',
    message: /mutated/,
  });

  // Proxy returning -0 length rejected.
  const negZeroArr = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() => canonicalize(negZeroArr), {
    name: 'TypeError',
    message: /length/,
  });
});
