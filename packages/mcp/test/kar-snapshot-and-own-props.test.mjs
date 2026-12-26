import assert from 'node:assert/strict';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import { MAX_KAR_PLAN_BYTES, snapshotJsonObject } from '../dist/kar-tools.js';

test('MCP KAR snapshotJsonObject rejects exotics, custom toJSON, sparse arrays, revoked proxies, and own __proto__', () => {
  const circular = {};
  circular.self = circular;

  const strippedError = new Error('boom');
  Object.setPrototypeOf(strippedError, null);

  const strippedPromise = Promise.resolve(1);
  Object.setPrototypeOf(strippedPromise, null);

  const strippedMap = new Map([['a', 1]]);
  Object.setPrototypeOf(strippedMap, null);

  const strippedSet = new Set([1]);
  Object.setPrototypeOf(strippedSet, null);

  const strippedDate = new Date();
  Object.setPrototypeOf(strippedDate, null);

  const spoofedTag = {};
  Object.defineProperty(spoofedTag, Symbol.toStringTag, { value: 'Error' });

  const sparse = [1];
  sparse.length = 3;

  const { proxy: revokedProxy, revoke } = Proxy.revocable({ ok: 1 }, {});
  revoke();

  const poisoned = JSON.parse('{"__proto__":{"tampered":true},"ok":1}');

  for (const bad of [
    circular,
    { id: 1n },
    undefined,
    new Error('err'),
    strippedError,
    strippedPromise,
    strippedMap,
    strippedSet,
    strippedDate,
    { nested: strippedPromise },
    { nested: strippedMap },
    spoofedTag,
    new Date(),
    new RegExp('a'),
    new Map(),
    new Set(),
    new Uint8Array([1, 2]),
    { nested: sparse },
    { toJSON: () => ({ tiny: true }) },
    revokedProxy,
    poisoned,
    { nested: poisoned },
  ]) {
    assert.throws(
      () => snapshotJsonObject(bad, 'KAR plan'),
      (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
    );
  }

  let reads = 0;
  const getterObj = {
    get payload() {
      reads += 1;
      return reads === 1 ? 'small' : 'x'.repeat(MAX_KAR_PLAN_BYTES + 10);
    },
  };
  const snap = snapshotJsonObject(getterObj, 'KAR plan');
  assert.equal(reads, 1);
  assert.equal(snap.payload, 'small');
  assert.equal(snap.payload, 'small');
});
