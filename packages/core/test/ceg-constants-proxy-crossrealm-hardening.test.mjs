import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  CEG_LIMITS,
  resolveLimits,
} from '../dist/experimental/kar/authoring/constants.js';

test('resolveLimits rejects revoked Proxy and throwing getPrototypeOf trap with contract Error', () => {
  const revoked = Proxy.revocable({ maxDepth: 10 }, {});
  revoked.revoke();
  assert.throws(
    () => resolveLimits(revoked.proxy),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      err.message === 'CEG limits override must be an object.'
  );

  const throwingProto = new Proxy(
    { maxDepth: 10 },
    {
      getPrototypeOf() {
        throw new Error('proto boom');
      },
    }
  );
  assert.throws(
    () => resolveLimits(throwingProto),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      err.message === 'CEG limits override must be an object.'
  );
});

test('resolveLimits rejects cross-realm, Proxy-wrapped, inherited, and primitive-boxed built-ins', () => {
  const badObjects = [
    vm.runInNewContext('new Date()'),
    vm.runInNewContext('/abc/'),
    vm.runInNewContext('new Map()'),
    vm.runInNewContext('new Set()'),
    vm.runInNewContext('new WeakMap()'),
    vm.runInNewContext('new WeakSet()'),
    vm.runInNewContext('new Error("x")'),
    vm.runInNewContext('Promise.resolve()'),
    vm.runInNewContext('new ArrayBuffer(8)'),
    vm.runInNewContext('new Number(5)'),
    vm.runInNewContext('new String("5")'),
    vm.runInNewContext('new Boolean(true)'),
    new Proxy(new Date(), {}),
    new Proxy(/abc/, {}),
    new Proxy(new Number(5), {}),
    new Proxy(new String('5'), {}),
    new Proxy(new Boolean(true), {}),
    Object.create(Date.prototype),
    Object(1n),
    Object(Symbol('s')),
    new Uint8Array(4),
  ];

  if (typeof SharedArrayBuffer === 'function') {
    const spoofedSab = vm.runInNewContext(
      'const b = new SharedArrayBuffer(8); Object.defineProperty(b, Symbol.toStringTag, { value: "Object" }); b'
    );
    badObjects.push(spoofedSab);
  }

  if (typeof Error.isError === 'function') {
    const spoofedErr = vm.runInNewContext(
      'const e = new Error("x"); Object.defineProperty(e, Symbol.toStringTag, { value: "Object" }); e'
    );
    badObjects.push(spoofedErr);
  }

  for (const bad of badObjects) {
    assert.throws(
      () => resolveLimits(bad),
      (err) =>
        err instanceof Error &&
        err.message === 'CEG limits override must be an object.',
      `expected rejection for built-in ${Object.prototype.toString.call(bad)}`
    );
  }
});

test('resolveLimits reads each limit property at most once (no TOCTOU double-read)', () => {
  let reads = 0;
  const proxy = new Proxy(
    { maxDepth: 12 },
    {
      getOwnPropertyDescriptor(target, prop) {
        if (prop === 'maxDepth') reads += 1;
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
      get(target, prop, receiver) {
        if (prop === 'maxDepth') reads += 1;
        return Reflect.get(target, prop, receiver);
      },
    }
  );
  const resolved = resolveLimits(proxy);
  assert.equal(resolved.maxDepth, 12);
  assert.equal(resolved.maxConcepts, CEG_LIMITS.maxConcepts);
  assert.equal(reads, 1);
});

test('resolveLimits wraps throwing getters into contract Error and resists Object.prototype.value and Object.prototype.get pollution', () => {
  const throwing = {};
  Object.defineProperty(throwing, 'maxConcepts', {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('secret boom');
    },
  });
  assert.throws(
    () => resolveLimits(throwing),
    (err) =>
      err instanceof Error &&
      /maxConcepts/.test(err.message) &&
      !/secret boom/.test(err.message)
  );

  const withGetter = {};
  let seenThis = null;
  Object.defineProperty(withGetter, 'maxDepth', {
    enumerable: true,
    configurable: true,
    get() {
      seenThis = this;
      return 16;
    },
  });

  const setterOnly = {};
  Object.defineProperty(setterOnly, 'maxDepth', {
    enumerable: true,
    configurable: true,
    set() {},
  });

  let pollutedGetCalls = 0;
  Object.defineProperty(Object.prototype, 'value', {
    value: 777,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(Object.prototype, 'get', {
    value: () => {
      pollutedGetCalls += 1;
      return 99;
    },
    configurable: true,
    writable: true,
  });
  try {
    const resolved = resolveLimits(withGetter);
    assert.equal(resolved.maxDepth, 16);
    assert.equal(seenThis, withGetter);

    const resolvedSetterOnly = resolveLimits(setterOnly);
    assert.equal(resolvedSetterOnly.maxDepth, CEG_LIMITS.maxDepth);
    assert.equal(pollutedGetCalls, 0);
  } finally {
    delete Object.prototype.value;
    delete Object.prototype.get;
  }
});
