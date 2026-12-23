import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CEG_LIMITS,
  resolveLimits,
} from '../dist/experimental/kar/authoring/constants.js';

test('resolveLimits accepts Object.create overrides ignoring inherited fields while rejecting unknown own keys', () => {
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
  // Unknown limit keys (including typos and __proto__) must be rejected
  assert.throws(() => resolveLimits({ maxRulez: 10 }), /Unknown CEG limit/);
  assert.throws(
    () => resolveLimits(JSON.parse('{"__proto__":1}')),
    /Unknown CEG limit/
  );

  // Symbol own keys rejected
  assert.throws(() => resolveLimits({ [Symbol('x')]: 1 }), /symbol/i);

  // Custom class instances, built-in prototype descendants, arguments,
  // prototype-stripped WeakRef/FinalizationRegistry/Promise/Error, and revoked Proxies rejected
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
  const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
  const strippedRegistry = Object.setPrototypeOf(
    new FinalizationRegistry(() => {}),
    null
  );
  const strippedPromise = Object.setPrototypeOf(Promise.resolve(1), null);
  const rejected = Promise.reject(new Error('silent'));
  Promise.prototype.then.call(
    rejected,
    () => {},
    () => {}
  );
  const strippedRejectedPromise = Object.setPrototypeOf(rejected, null);
  const dateChild = Object.create(new Date());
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
    tagged,
    strippedError,
    strippedWeakRef,
    strippedRegistry,
    strippedPromise,
    strippedRejectedPromise,
    revoked,
  ]) {
    assert.throws(
      () => resolveLimits(bad),
      /CEG limits override must be an object\./
    );
  }

  // Throwing getter fails closed with clear message
  const throwing = {};
  Object.defineProperty(throwing, 'maxDepth', {
    enumerable: true,
    get() {
      throw new Error('boom');
    },
  });
  assert.throws(() => resolveLimits(throwing), /could not be read/);

  // Negative / zero / -0 / non-integer values rejected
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
});
