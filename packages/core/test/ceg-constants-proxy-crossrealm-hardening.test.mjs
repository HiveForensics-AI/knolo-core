import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  CEG_LIMITS,
  resolveLimits,
} from '../dist/experimental/kar/authoring/constants.js';

test('resolveLimits rejects revoked Proxy with contract Error instead of raw V8 TypeError', () => {
  const revoked = Proxy.revocable({ maxDepth: 10 }, {});
  revoked.revoke();
  assert.throws(
    () => resolveLimits(revoked.proxy),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      err.message === 'CEG limits override must be an object.'
  );
});

test('resolveLimits rejects cross-realm built-in non-record objects', () => {
  const crossRealmBuiltIns = [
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
  ];
  for (const bad of crossRealmBuiltIns) {
    assert.throws(
      () => resolveLimits(bad),
      (err) =>
        err instanceof Error &&
        err.message === 'CEG limits override must be an object.',
      `expected rejection for cross-realm ${Object.prototype.toString.call(bad)}`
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

test('resolveLimits wraps throwing getters into contract Error and resists Object.prototype.value pollution', () => {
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
  Object.defineProperty(Object.prototype, 'value', {
    value: 777,
    configurable: true,
    writable: true,
  });
  try {
    const resolved = resolveLimits(withGetter);
    assert.equal(resolved.maxDepth, 16);
    assert.equal(seenThis, withGetter);
  } finally {
    delete Object.prototype.value;
  }
});
