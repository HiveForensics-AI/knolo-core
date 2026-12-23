import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { buildReflexImageV1, verifyReflexImageV1 } from '../dist/index.js';

function sampleBytes() {
  return buildReflexImageV1({ namespace: 'support', atoms: [], bundles: [] })
    .image.bytes;
}

test('verifyReflexImageV1 rejects prototype-stripped, tag-spoofed, and cross-realm exotic built-ins as limits', () => {
  const bytes = sampleBytes();

  const strippedErr = new Error('boom');
  Object.setPrototypeOf(strippedErr, null);

  const tagSpoofedErr = Object.assign(new Error('spoof'), {
    [Symbol.toStringTag]: 'Object',
  });

  const reparentedDate = new Date();
  Object.setPrototypeOf(reparentedDate, Object.prototype);

  const crossRealmErr = vm.runInNewContext('new Error("cross")');
  const crossRealmDate = vm.runInNewContext('new Date()');
  const crossRealmMap = vm.runInNewContext('new Map()');
  const fakeArgs = (function () {
    return arguments;
  })();
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  const rejected = Promise.reject(new Error('probe'));
  rejected.catch(() => {});

  for (const bad of [
    strippedErr,
    tagSpoofedErr,
    reparentedDate,
    crossRealmErr,
    crossRealmDate,
    crossRealmMap,
    fakeArgs,
    revoked,
    new WeakMap(),
    new WeakSet(),
    Promise.resolve(),
    Object.setPrototypeOf(new WeakRef({}), null),
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    Object.setPrototypeOf(Promise.resolve(), null),
    Object.setPrototypeOf(rejected, null),
  ]) {
    assert.throws(
      () => verifyReflexImageV1(bytes, bad),
      /Invalid Reflex verification limits/
    );
  }
});

test('verifyReflexImageV1 single-reads limits and snapshots binary input bytes safely', () => {
  const bytes = sampleBytes();
  let reads = 0;
  const limits = {
    get maxObjects() {
      reads += 1;
      return reads === 1 ? 100 : 0;
    },
  };
  const verified = verifyReflexImageV1(bytes, limits);
  assert.equal(verified.valid, true);
  assert.equal(reads, 1);

  if (typeof SharedArrayBuffer === 'function') {
    const sab = new SharedArrayBuffer(bytes.byteLength);
    new Uint8Array(sab).set(bytes);
    assert.equal(verifyReflexImageV1(sab).valid, true);
  }
});
