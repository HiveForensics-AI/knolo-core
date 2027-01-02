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

  const hugeSparse = new Array(10_000_000);
  assert.throws(() => canonicalize(hugeSparse), /sparse/);

  for (const badNum of [
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ]) {
    assert.throws(() => canonicalize(badNum), /non-finite/);
  }
  for (const badVal of [1n, Symbol('s'), () => {}]) {
    assert.throws(() => canonicalize(badVal), /unsupported type/);
  }

  assert.equal(canonicalize(-0), '0');
  assert.equal(canonicalize({ b: 1, a: 2 }), '{"a":2,"b":1}');
  assert.equal(
    canonicalize(Object.assign(Object.create(null), { z: 1, a: 2 })),
    '{"a":2,"z":1}'
  );
  assert.match(digest({ a: 1 }), /^sha256-[0-9a-f]{64}$/);
});

test('canonicalize rejects exotic built-ins, stripped Errors/WeakRef/FinalizationRegistry/rejected Promise, custom protos, and hostile Proxies', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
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
    const rejected = Promise.reject(new Error('boom'));
    rejected.catch(() => {});
    const strippedRejected = Object.setPrototypeOf(rejected, null);
    const strippedWr = Object.setPrototypeOf(new WeakRef({}), null);
    const strippedFr = Object.setPrototypeOf(
      new FinalizationRegistry(() => {}),
      null
    );
    class Custom {}

    for (const exotic of [
      new Date(),
      Object.setPrototypeOf(new Date(), null),
      new Map(),
      Object.setPrototypeOf(new Map(), null),
      new Set(),
      Object.setPrototypeOf(new Set(), null),
      /abc/,
      strippedError,
      tagSpoofedError,
      protoTagError,
      argsObj,
      new Number(5),
      new Uint8Array([1, 2]),
      new WeakRef({}),
      strippedWr,
      new FinalizationRegistry(() => {}),
      strippedFr,
      rejected,
      strippedRejected,
      Object.setPrototypeOf(new URL('https://example.com'), null),
      Object.setPrototypeOf(new URL('https://example.com'), Object.prototype),
      Object.setPrototypeOf(new URLSearchParams('a=1'), null),
      Object.setPrototypeOf(new DOMException('d'), null),
      new Custom(),
      Object.create({ inherited: 1 }),
    ]) {
      assert.throws(() => canonicalize(exotic), /non-plain or exotic/);
    }

    const rev = Proxy.revocable({}, {});
    rev.revoke();
    assert.throws(() => canonicalize(rev.proxy), /revoked or hostile/);

    const negZeroLen = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return -0;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(() => canonicalize(negZeroLen), /invalid array length/);

    const throwingGetter = {};
    Object.defineProperty(throwingGetter, 'a', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    assert.throws(() => canonicalize(throwingGetter), /throwing property/);

    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
