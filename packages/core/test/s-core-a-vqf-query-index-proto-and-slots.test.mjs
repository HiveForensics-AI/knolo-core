import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  canonicalCbor,
  decodeCanonicalCbor,
  digestDomain,
} from '../dist/cbor.js';
import {
  decodeVqfQueryIndexPayload,
  encodeVqfQueryIndexPayload,
} from '../dist/compression/vqf1/query_index_codec.js';

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

function makeQueryIndexPayload(withProtoKey = false) {
  const stateRoot = `sha256-${'1'.repeat(64)}`;
  const obj1 = `sha256-${'2'.repeat(64)}`;
  const kindPostings = {};
  Object.defineProperty(kindPostings, withProtoKey ? '__proto__' : 'source', {
    value: [obj1],
    enumerable: true,
    writable: true,
    configurable: true,
  });
  const fieldPostings = {};
  Object.defineProperty(fieldPostings, withProtoKey ? '__proto__' : 'tag:a', {
    value: [obj1],
    enumerable: true,
    writable: true,
    configurable: true,
  });
  const body = {
    fieldPostings,
    kindPostings,
    objectIds: [obj1],
    stateRoot,
    version: 1,
  };
  const indexRoot = digestDomain('query-index', canonicalCbor(body));
  return canonicalCbor({ ...body, indexRoot });
}

test('query-index codec preserves __proto__ posting keys as own data properties across round-trip', () => {
  const logical = makeQueryIndexPayload(true);
  const encoded = encodeVqfQueryIndexPayload(logical);
  assert.equal(encoded.statistics.kindKeyCount, 1);
  assert.equal(encoded.statistics.fieldKeyCount, 1);

  const decoded = decodeVqfQueryIndexPayload(encoded.bytes);
  assert.deepEqual(decoded.logicalPayload, logical);
  const parsed = decodeCanonicalCbor(decoded.logicalPayload);
  assert.equal(
    Object.prototype.hasOwnProperty.call(parsed.kindPostings, '__proto__'),
    true
  );
  assert.equal(
    Object.prototype.hasOwnProperty.call(parsed.fieldPostings, '__proto__'),
    true
  );
});

test('query-index codec rejects exotic options/limits, throwing getters, inherited limits, -0 limits, detached & OOB resizable buffers', () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const logical = makeQueryIndexPayload(false);
    const encoded = encodeVqfQueryIndexPayload(logical).bytes;

    const rejected = Promise.reject(new Error('silent'));
    rejected.catch(() => {});
    const strippedError = Object.setPrototypeOf(new Error('x'), null);
    const tagSpoofedError = Object.defineProperty(
      Object.setPrototypeOf(new Error('x'), null),
      Symbol.toStringTag,
      { value: 'Object', configurable: true }
    );
    const argsObj = (function () {
      return arguments;
    })();
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    const stickyRe = /abc/g;
    stickyRe.lastIndex = 2;

    for (const bad of [
      null,
      [],
      new Date(),
      strippedError,
      tagSpoofedError,
      argsObj,
      revoked.proxy,
      Object.create({ limits: { maxObjects: 0 } }),
      Object.create(Object.assign(Object.create(null), { maxObjects: 0 })),
      Object.setPrototypeOf(new WeakRef({}), null),
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      Object.setPrototypeOf(rejected, null),
      Object.setPrototypeOf(new URL('https://example.com'), null),
      Object.setPrototypeOf(stickyRe, null),
      Object.setPrototypeOf(new Map().entries(), null),
      Object.setPrototypeOf(new Set().values(), null),
      Object.setPrototypeOf((function* () {})(), null),
      Object.setPrototypeOf([][Symbol.iterator](), null),
      Object.setPrototypeOf(''[Symbol.iterator](), null),
      Object.setPrototypeOf('a'.matchAll(/a/g), null),
      Object.setPrototypeOf(new DOMException('x'), null),
      Object.setPrototypeOf(new EventTarget(), null),
      Object.setPrototypeOf(new Headers(), null),
      Object.setPrototypeOf(new FormData(), null),
      Object.setPrototypeOf(new Response(), null),
      Object.setPrototypeOf(new Request('https://example.invalid'), null),
      Object.setPrototypeOf(new WritableStream(), null),
      Object.setPrototypeOf(new TransformStream(), null),
      Object.setPrototypeOf(new Intl.PluralRules(), null),
      Object.setPrototypeOf(new Intl.RelativeTimeFormat(), null),
      Object.setPrototypeOf(new Intl.ListFormat(), null),
      Object.setPrototypeOf(new Intl.Segmenter(), null),
      Object.setPrototypeOf(
        new Intl.DisplayNames(['en'], { type: 'language' }),
        null
      ),
      Object.setPrototypeOf(new Intl.Locale('en'), null),
      ...(typeof process?.getBuiltinModule === 'function'
        ? [Object.setPrototypeOf((async function* () {})(), null)]
        : []),
    ]) {
      assert.throws(
        () => encodeVqfQueryIndexPayload(logical, bad),
        /plain object/i
      );
      assert.throws(
        () => decodeVqfQueryIndexPayload(encoded, bad),
        /plain object/i
      );
      assert.throws(
        () => encodeVqfQueryIndexPayload(logical, { limits: bad }),
        /plain object/i
      );
      assert.throws(
        () => decodeVqfQueryIndexPayload(encoded, { limits: bad }),
        /plain object/i
      );
    }
    assert.equal(stickyRe.lastIndex, 2);

    assert.throws(
      () =>
        encodeVqfQueryIndexPayload(logical, {
          get limits() {
            throw new Error('boom');
          },
        }),
      /plain object/i
    );
    assert.throws(
      () =>
        encodeVqfQueryIndexPayload(logical, {
          limits: {
            get maxObjects() {
              throw new Error('boom');
            },
          },
        }),
      /plain object/i
    );

    assert.equal(
      encodeVqfQueryIndexPayload(logical, { limits: Object.create(null) })
        .statistics.objectCount,
      1
    );

    for (const key of [
      'maxEntries',
      'maxBytes',
      'maxLogicalBytes',
      'maxPhysicalBytes',
      'maxObjects',
      'maxPostings',
      'maxKeys',
      'maxDigests',
      'maxStrings',
    ]) {
      assert.throws(
        () => encodeVqfQueryIndexPayload(logical, { limits: { [key]: -0 } }),
        RangeError
      );
      assert.throws(
        () => decodeVqfQueryIndexPayload(encoded, { limits: { [key]: -0 } }),
        RangeError
      );
    }

    const crossLogical = vm.runInNewContext(
      `new Uint8Array([${Array.from(logical).join(',')}])`
    );
    const crossPhysical = vm.runInNewContext(
      `new Uint8Array([${Array.from(encoded).join(',')}])`
    );
    assert.deepEqual(
      decodeVqfQueryIndexPayload(encodeVqfQueryIndexPayload(crossLogical).bytes)
        .logicalPayload,
      logical
    );
    assert.deepEqual(
      decodeVqfQueryIndexPayload(crossPhysical).logicalPayload,
      logical
    );

    const sab = new SharedArrayBuffer(encoded.byteLength);
    const sabView = new Uint8Array(sab);
    sabView.set(encoded);
    assert.deepEqual(
      decodeVqfQueryIndexPayload(sabView).logicalPayload,
      logical
    );

    const shadowed = encoded.slice();
    Object.defineProperty(shadowed, 'length', { value: 0 });
    assert.deepEqual(
      decodeVqfQueryIndexPayload(shadowed).logicalPayload,
      logical
    );

    const ab1 = logical.buffer.slice(0);
    const detachedLogical = new Uint8Array(ab1);
    detachArrayBuffer(ab1);
    assert.throws(
      () => encodeVqfQueryIndexPayload(detachedLogical),
      /detached/i
    );

    const ab2 = encoded.buffer.slice(0);
    const detachedPhysical = new Uint8Array(ab2);
    detachArrayBuffer(ab2);
    assert.throws(
      () => decodeVqfQueryIndexPayload(detachedPhysical),
      /detached/i
    );

    const rab = new ArrayBuffer(64, { maxByteLength: 128 });
    const oob = new Uint8Array(rab, 32, 16);
    rab.resize(8);
    assert.throws(
      () => encodeVqfQueryIndexPayload(oob),
      /detached|out of bounds/i
    );
    assert.throws(
      () => decodeVqfQueryIndexPayload(oob),
      /detached|out of bounds/i
    );

    const { proxy: revokedBytes, revoke: revokeBytes } = Proxy.revocable(
      logical.slice(),
      {}
    );
    revokeBytes();
    assert.throws(() => encodeVqfQueryIndexPayload(revokedBytes), /bytes/i);
    assert.throws(
      () => encodeVqfQueryIndexPayload(new Uint16Array(4)),
      /bytes/i
    );

    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
