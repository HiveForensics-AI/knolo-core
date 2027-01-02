import assert from 'node:assert/strict';
import test from 'node:test';
import { KnoloPluginError } from '../dist/index.js';
import {
  assertStatusParameters,
  snapshotGetParameters,
  snapshotSearchParameters,
  snapshotVerifyImageId,
} from '../dist/tool_parameters.js';

function isQueryInvalid(error) {
  return error instanceof KnoloPluginError && error.code === 'QUERY_INVALID';
}

test('snapshotSearchParameters copies valid search inputs and isolates imageIds mutations', () => {
  const imageIds = ['mount-a', 'mount-b'];
  const snapshot = snapshotSearchParameters({
    query: 'enterprise refunds',
    imageIds,
    limit: 5,
  });
  imageIds.push('mount-c');
  assert.deepEqual(snapshot, {
    query: 'enterprise refunds',
    imageIds: ['mount-a', 'mount-b'],
    limit: 5,
  });

  const nullProto = Object.assign(Object.create(null), {
    query: 'monthly plans',
  });
  assert.deepEqual(snapshotSearchParameters(nullProto), {
    query: 'monthly plans',
  });
});

test('snapshotGetParameters copies valid get inputs once', () => {
  const snapshot = snapshotGetParameters({
    imageId: 'support-policy',
    objectId: 'obj-1',
    stateRoot: 'sha256-' + 'a'.repeat(64),
    start: 0,
    end: 32,
  });
  assert.deepEqual(snapshot, {
    imageId: 'support-policy',
    objectId: 'obj-1',
    stateRoot: 'sha256-' + 'a'.repeat(64),
    start: 0,
    end: 32,
  });
});

test('snapshotVerifyImageId rejects empty strings, non-strings, and invalid containers', () => {
  assert.equal(snapshotVerifyImageId(undefined), undefined);
  assert.equal(snapshotVerifyImageId({}), undefined);
  assert.equal(
    snapshotVerifyImageId({ imageId: 'support-policy' }),
    'support-policy'
  );

  for (const bad of [
    null,
    'support-policy',
    ['support-policy'],
    { imageId: '' },
    { imageId: 123 },
    { imageId: null },
  ]) {
    assert.throws(() => snapshotVerifyImageId(bad), isQueryInvalid);
  }
});

test('parameter snapshots fail closed on getters, __proto__, exotics, proxies, and sparse arrays', () => {
  const getterGet = {
    imageId: 'support-policy',
    stateRoot: 'sha256-' + 'b'.repeat(64),
  };
  let reads = 0;
  Object.defineProperty(getterGet, 'objectId', {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? 'allowed-obj' : 'secret-obj';
    },
  });
  assert.throws(() => snapshotGetParameters(getterGet), isQueryInvalid);
  assert.equal(reads, 0);

  const getterSearch = { query: 'refunds' };
  Object.defineProperty(getterSearch, 'limit', {
    enumerable: true,
    get() {
      return 1;
    },
  });
  assert.throws(() => snapshotSearchParameters(getterSearch), isQueryInvalid);

  const getterArray = ['mount-a'];
  Object.defineProperty(getterArray, 1, {
    enumerable: true,
    get() {
      return 'mount-b';
    },
  });
  assert.throws(
    () =>
      snapshotSearchParameters({
        query: 'refunds',
        imageIds: getterArray,
      }),
    isQueryInvalid
  );

  const sparse = new Array(1);
  assert.throws(
    () => snapshotSearchParameters({ query: 'refunds', imageIds: sparse }),
    isQueryInvalid
  );

  const protoSearch = JSON.parse('{"query":"refunds","__proto__":{"x":1}}');
  assert.throws(() => snapshotSearchParameters(protoSearch), isQueryInvalid);

  const strippedMap = new Map([['query', 'refunds']]);
  Object.setPrototypeOf(strippedMap, null);
  assert.throws(() => snapshotSearchParameters(strippedMap), isQueryInvalid);

  const proxied = new Proxy({ query: 'refunds' }, {});
  assert.throws(() => snapshotSearchParameters(proxied), isQueryInvalid);

  const revokedRecord = Proxy.revocable({ query: 'refunds' }, {});
  revokedRecord.revoke();
  assert.throws(
    () => snapshotSearchParameters(revokedRecord.proxy),
    isQueryInvalid
  );

  const revokedArray = Proxy.revocable(['mount-a'], {});
  revokedArray.revoke();
  assert.throws(
    () =>
      snapshotSearchParameters({
        query: 'refunds',
        imageIds: revokedArray.proxy,
      }),
    isQueryInvalid
  );

  const throwingTrap = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('trap boom');
      },
    }
  );
  assert.throws(() => snapshotGetParameters(throwingTrap), isQueryInvalid);
  assert.throws(() => snapshotVerifyImageId(throwingTrap), isQueryInvalid);
  assert.throws(() => assertStatusParameters(throwingTrap), isQueryInvalid);

  assert.throws(() => snapshotSearchParameters(null), isQueryInvalid);
  assert.throws(() => snapshotGetParameters(undefined), isQueryInvalid);
  assert.throws(
    () =>
      snapshotGetParameters({
        imageId: 'a',
        objectId: 'b',
        stateRoot: 'c',
        start: -1,
      }),
    isQueryInvalid
  );
  assert.throws(() => assertStatusParameters(null), isQueryInvalid);
  assert.throws(() => assertStatusParameters(new Date()), isQueryInvalid);
  assertStatusParameters(undefined);
  assertStatusParameters({});
});
