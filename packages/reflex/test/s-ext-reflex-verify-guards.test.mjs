import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { buildReflexImageV1, verifyReflexImageV1 } from '../dist/index.js';

function sampleBytes() {
  return buildReflexImageV1({ namespace: 'support', atoms: [], bundles: [] })
    .image.bytes;
}

test('verifyReflexImageV1 rejects prototype-stripped, tag-spoofed, Web/generator, and cross-realm exotic built-ins as limits without unhandledRejection', async () => {
  const bytes = sampleBytes();
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);

  try {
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
    const unhandledRejected = Promise.reject(new Error('probe-unhandled'));
    Object.setPrototypeOf(unhandledRejected, null);
    const forgedProto = Object.create(null);
    forgedProto.constructor = function Object() {};
    const forgedInstance = Object.create(forgedProto);

    class CustomLimits {}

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
      unhandledRejected,
      Object.setPrototypeOf(new Map().entries(), null),
      Object.setPrototypeOf(new Set().values(), null),
      Object.setPrototypeOf([1][Symbol.iterator](), null),
      Object.setPrototypeOf('a'[Symbol.iterator](), null),
      Object.setPrototypeOf('a'.matchAll(/a/g), null),
      Object.setPrototypeOf(new Event('x'), null),
      Object.setPrototypeOf(new ReadableStream(), null),
      Object.setPrototypeOf(new Intl.DateTimeFormat(), null),
      Object.setPrototypeOf(
        (function* () {
          yield 1;
        })(),
        null
      ),
      Object.setPrototypeOf(new URL('https://example.com'), null),
      Object.setPrototypeOf(new URLSearchParams('a=1'), null),
      Object.setPrototypeOf(new DOMException('boom'), null),
      Object.setPrototypeOf(new AbortController().signal, null),
      Object.setPrototypeOf(new AbortController(), null),
      Object.setPrototypeOf(new Blob(['a']), null),
      Object.setPrototypeOf(new TextEncoder(), null),
      Object.setPrototypeOf(new TextDecoder(), null),
      ...(typeof process.getBuiltinModule === 'function'
        ? [Object.setPrototypeOf((async function* () {})(), null)]
        : []),
      Object.create(new Date()),
      new CustomLimits(),
      forgedInstance,
    ]) {
      assert.throws(
        () => verifyReflexImageV1(bytes, bad),
        /Invalid Reflex verification limits/
      );
    }

    // Valid null-prototype, Object.create({...}), and cross-realm plain limits still pass
    const nullLimits = Object.assign(Object.create(null), { maxObjects: 100 });
    assert.equal(verifyReflexImageV1(bytes, nullLimits).valid, true);
    const crossPlain = vm.runInNewContext('({ maxObjects: 100 })');
    assert.equal(verifyReflexImageV1(bytes, crossPlain).valid, true);

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled.length, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('verifyReflexImageV1 single-reads limits, guards throwing limit getters, and rejects shrunk resizable buffers', () => {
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

  const throwingLimits = {
    get maxObjects() {
      throw new Error('limits getter boom');
    },
  };
  assert.throws(
    () => verifyReflexImageV1(bytes, throwingLimits),
    /Invalid Reflex verification limits/
  );

  // Shrunk out-of-bounds resizable ArrayBuffer view must be rejected in O(1)
  const rab = new ArrayBuffer(16, { maxByteLength: 64 });
  const shrunkView = new Uint8Array(rab, 8, 8);
  rab.resize(4);
  assert.throws(
    () => verifyReflexImageV1(shrunkView),
    /Reflex image input must be a Uint8Array or ArrayBuffer/
  );

  if (typeof SharedArrayBuffer === 'function') {
    const sab = new SharedArrayBuffer(bytes.byteLength);
    new Uint8Array(sab).set(bytes);
    assert.equal(verifyReflexImageV1(sab).valid, true);
  }
});
