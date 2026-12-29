import assert from 'node:assert/strict';
import test from 'node:test';
import {
  contentCachePath,
  endpointPath,
  knoloHome,
  offerClaimPath,
  partialPath,
  receiptPath,
} from '../dist/paths.js';

const HEX64 = 'a'.repeat(64);
const OFFER_ID = `sha256-${HEX64}`;

test('exchange path helpers reject C1 control characters and Unicode BiDi/format characters', () => {
  for (const bad of [
    '/tmp/home\u0085evil',
    '/tmp/home\u009bevil',
    '/tmp/home\u202eevil',
    '/tmp/home\u200bevil',
    '/tmp/home\ufeffevil',
  ]) {
    assert.throws(
      () => knoloHome({ KNOLO_HOME: bad }, '/tmp/fallback'),
      /Malformed V5 exchange KNOLO_HOME/
    );
    assert.throws(
      () => knoloHome({}, bad),
      /Malformed V5 exchange home directory/
    );
    assert.throws(
      () => contentCachePath(bad, HEX64),
      /Malformed V5 exchange home directory/
    );
    assert.throws(
      () => receiptPath(bad, OFFER_ID),
      /Malformed V5 exchange home directory/
    );
    assert.throws(
      () => partialPath(bad, OFFER_ID),
      /Malformed V5 exchange home directory/
    );
    assert.throws(
      () => offerClaimPath(bad, OFFER_ID),
      /Malformed V5 exchange home directory/
    );
    assert.throws(
      () => endpointPath(bad),
      /Malformed V5 exchange store directory/
    );
  }
});

test('knoloHome rejects prototype-stripped Errors, tag-spoofed Errors, arguments, and boxed primitives as env', () => {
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
  })(1);

  for (const badEnv of [
    Object.assign(strippedError, { KNOLO_HOME: '/tmp/ok' }),
    Object.assign(tagSpoofedError, { KNOLO_HOME: '/tmp/ok' }),
    Object.assign(protoTagError, { KNOLO_HOME: '/tmp/ok' }),
    Object.assign(argsObj, { KNOLO_HOME: '/tmp/ok' }),
    Object.assign(new String('x'), { KNOLO_HOME: '/tmp/ok' }),
    Object.assign(new WeakSet(), { KNOLO_HOME: '/tmp/ok' }),
  ]) {
    assert.throws(
      () => knoloHome(badEnv, '/tmp/fallback'),
      /Malformed V5 exchange env/
    );
  }

  // Inherited KNOLO_HOME on a local prototype chain is ignored (falls back to home)
  const inheritedEnv = Object.create({ KNOLO_HOME: '/tmp/injected' });
  assert.equal(knoloHome(inheritedEnv, '/tmp/fallback').endsWith('.knolo'), true);

  // Single-read getter on KNOLO_HOME
  let reads = 0;
  const getterEnv = {};
  Object.defineProperty(getterEnv, 'KNOLO_HOME', {
    enumerable: true,
    get() {
      reads += 1;
      return '/tmp/custom-once';
    },
  });
  knoloHome(getterEnv, '/tmp/fallback');
  assert.equal(reads, 1);
});
