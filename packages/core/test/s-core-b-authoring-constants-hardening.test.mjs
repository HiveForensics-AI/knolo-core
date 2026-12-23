import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveLimits } from '../dist/experimental/kar/authoring/constants.js';

test('resolveLimits rejects unknown keys, symbol keys, custom prototypes, arguments, revoked Proxies, and throwing getters', () => {
  // Unknown limit keys (including typos and __proto__) must be rejected
  assert.throws(() => resolveLimits({ maxRulez: 10 }), /Unknown CEG limit/);
  assert.throws(
    () => resolveLimits(JSON.parse('{"__proto__":1}')),
    /Unknown CEG limit/
  );

  // Symbol own keys rejected
  assert.throws(() => resolveLimits({ [Symbol('x')]: 1 }), /symbol/i);

  // Custom-prototype objects, arguments, and own Symbol.toStringTag rejected
  const argsObj = (function () {
    return arguments;
  })();
  class CustomLimits {
    maxDepth = 8;
  }
  const tagged = { maxDepth: 8, [Symbol.toStringTag]: 'Object' };
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  for (const bad of [argsObj, new CustomLimits(), tagged, revoked]) {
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
  for (const badVal of [0, -0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '10']) {
    assert.throws(() => resolveLimits({ maxDepth: badVal }), /positive safe integer/);
  }
});
