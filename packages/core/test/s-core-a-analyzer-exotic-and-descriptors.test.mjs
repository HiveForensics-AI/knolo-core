import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  analyzerProfileDigest,
  resolveAnalyzerProfile,
} from '../dist/index.js';

test('analyzerProfileDigest rejects prototype-stripped Errors, WeakRef/FinalizationRegistry, arguments, and revoked proxies', () => {
  const base = resolveAnalyzerProfile();
  const strippedError = Object.assign(Object.setPrototypeOf(new Error('x'), null), base);
  const tagSpoofedError = Object.defineProperty(
    Object.assign(Object.setPrototypeOf(new Error('x'), null), base),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const customProto = Object.create(null, {
    [Symbol.toStringTag]: { value: 'Object', configurable: true },
  });
  const protoTagError = Object.assign(
    Object.setPrototypeOf(new Error('x'), customProto),
    base
  );
  const argsObj = (function () {
    return Object.assign(arguments, base);
  })();
  const strippedWeakRef = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), null),
    base
  );
  const strippedFR = Object.assign(
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    base
  );
  const strippedMap = Object.assign(Object.setPrototypeOf(new Map(), null), base);
  const revoked = Proxy.revocable({ ...base }, {});
  revoked.revoke();

  for (const bad of [
    strippedError,
    tagSpoofedError,
    protoTagError,
    argsObj,
    strippedWeakRef,
    strippedFR,
    strippedMap,
    revoked.proxy,
  ]) {
    assert.throws(() => analyzerProfileDigest(bad), /Invalid analyzer profile/);
  }

  // Cross-realm plain object must still succeed and match canonical digest.
  const crossRealm = vm.runInNewContext(`(${JSON.stringify(base)})`);
  assert.equal(analyzerProfileDigest(crossRealm), analyzerProfileDigest(base));
});

test('analyzerProfileDigest reads each own property once and handles throwing Proxy traps cleanly', () => {
  const base = resolveAnalyzerProfile();
  let idReads = 0;
  const singleRead = { ...base };
  Object.defineProperty(singleRead, 'id', {
    enumerable: true,
    get() {
      idReads += 1;
      return idReads === 1 ? base.id : 'evil';
    },
  });
  assert.equal(analyzerProfileDigest(singleRead), analyzerProfileDigest(base));
  assert.equal(idReads, 1);

  const throwingKeys = new Proxy(base, {
    ownKeys() {
      throw new Error('trap');
    },
  });
  assert.throws(() => analyzerProfileDigest(throwingKeys), /Invalid analyzer profile/);
});
