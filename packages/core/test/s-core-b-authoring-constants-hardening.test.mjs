import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  CEG_LIMITS,
  resolveLimits,
} from '../dist/experimental/kar/authoring/constants.js';

test('resolveLimits accepts Object.create and cross-realm plain overrides while rejecting unknown own keys', () => {
  const inheritedOnly = Object.create({ maxConcepts: 1, maxRelations: 2 });
  assert.deepEqual(resolveLimits(inheritedOnly), CEG_LIMITS);

  const inheritedWithOwn = Object.assign(
    Object.create({ maxConcepts: 1, maxRelations: 2 }),
    { maxDepth: 10 }
  );
  assert.deepEqual(resolveLimits(inheritedWithOwn), {
    ...CEG_LIMITS,
    maxDepth: 10,
  });

  const crossRealm = vm.runInNewContext('({ maxDepth: 12 })');
  assert.deepEqual(resolveLimits(crossRealm), {
    ...CEG_LIMITS,
    maxDepth: 12,
  });

  const inheritedWithUnknownOwn = Object.assign(
    Object.create({ maxConcepts: 1 }),
    { unknownLimit: 5 }
  );
  assert.throws(
    () => resolveLimits(inheritedWithUnknownOwn),
    /Unknown CEG limit/
  );
});

test('resolveLimits rejects unknown keys, symbol keys, class instances, exotic built-ins, revoked Proxies, and throwing getters', () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);

  try {
    assert.throws(() => resolveLimits({ maxRulez: 10 }), /Unknown CEG limit/);
    assert.throws(
      () => resolveLimits(JSON.parse('{"__proto__":1}')),
      /Unknown CEG limit/
    );
    assert.throws(() => resolveLimits({ [Symbol('x')]: 1 }), /symbol/i);

    const argsObj = (function () {
      return arguments;
    })();
    class CustomLimits {
      maxDepth = 8;
    }
    class SubLimits extends CustomLimits {}
    class NullParentClass {}
    Object.setPrototypeOf(NullParentClass.prototype, null);

    const tagged = { maxDepth: 8, [Symbol.toStringTag]: 'Object' };
    const strippedError = Object.setPrototypeOf(new Error('boom'), null);
    const tagSpoofedError = Object.assign(
      Object.setPrototypeOf(new Error('boom'), null),
      { [Symbol.toStringTag]: 'Object' }
    );
    const protoTagSpoofedError = Object.setPrototypeOf(
      new Error('boom'),
      Object.create(null, { [Symbol.toStringTag]: { value: 'Object' } })
    );
    const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
    const strippedRegistry = Object.setPrototypeOf(
      new FinalizationRegistry(() => {}),
      null
    );
    const strippedPromise = Object.setPrototypeOf(Promise.resolve(1), null);
    const rejected = Promise.reject(new Error('silent'));
    rejected.catch(() => {});
    const strippedRejectedPromise = Object.setPrototypeOf(rejected, null);
    const strippedUrl = Object.setPrototypeOf(
      new URL('https://example.com'),
      null
    );
    const strippedParams = Object.setPrototypeOf(
      new URLSearchParams('a=1'),
      null
    );
    const stickyRe = /abc/g;
    stickyRe.lastIndex = 2;
    const strippedRe = Object.setPrototypeOf(stickyRe, null);
    const dateChild = Object.create(new Date());
    const arrayChild = Object.create([1, 2]);
    const customChild = Object.create(new CustomLimits());
    const { proxy: revoked, revoke } = Proxy.revocable({}, {});
    revoke();

    for (const bad of [
      argsObj,
      new CustomLimits(),
      new SubLimits(),
      new NullParentClass(),
      customChild,
      dateChild,
      arrayChild,
      tagged,
      strippedError,
      tagSpoofedError,
      protoTagSpoofedError,
      strippedWeakRef,
      strippedRegistry,
      strippedPromise,
      strippedRejectedPromise,
      strippedUrl,
      strippedParams,
      strippedRe,
      revoked,
    ]) {
      assert.throws(
        () => resolveLimits(bad),
        /CEG limits override must be an object\./
      );
    }

    assert.equal(stickyRe.lastIndex, 2);

    const throwing = {};
    Object.defineProperty(throwing, 'maxDepth', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    assert.throws(() => resolveLimits(throwing), /could not be read/);

    for (const badVal of [
      0,
      -0,
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      '10',
    ]) {
      assert.throws(
        () => resolveLimits({ maxDepth: badVal }),
        /positive safe integer/
      );
    }

    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
