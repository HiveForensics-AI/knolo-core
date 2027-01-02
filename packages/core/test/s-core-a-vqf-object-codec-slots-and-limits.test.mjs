import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { canonicalCbor, digestDomain } from '../dist/cbor.js';
import {
  decodeVqfObjectPayload,
  encodeVqfObjectPayload,
} from '../dist/compression/vqf1/object_codec.js';

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

function makeLogicalObjectPayload() {
  const bytes = new TextEncoder().encode('hello object payload');
  const meta = { title: 'demo' };
  const id = digestDomain(
    'object',
    canonicalCbor({ kind: 'source', bytes, meta })
  );
  return canonicalCbor([{ id, kind: 'source', bytes, meta }]);
}

test('object codec rejects exotic options/limits, throwing getters, inherited limits, non-boolean sourceSpans, and -0 limits', () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const logical = makeLogicalObjectPayload();
    const encoded = encodeVqfObjectPayload(logical).bytes;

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
        () => encodeVqfObjectPayload(logical, bad),
        /plain object/i
      );
      assert.throws(
        () => decodeVqfObjectPayload(encoded, bad),
        /plain object/i
      );
      assert.throws(
        () => encodeVqfObjectPayload(logical, { limits: bad }),
        /plain object/i
      );
      assert.throws(
        () => decodeVqfObjectPayload(encoded, { limits: bad }),
        /plain object/i
      );
    }
    assert.equal(stickyRe.lastIndex, 2);

    assert.throws(
      () =>
        encodeVqfObjectPayload(logical, {
          get sourceSpans() {
            throw new Error('boom');
          },
        }),
      /plain object/i
    );
    assert.throws(
      () =>
        encodeVqfObjectPayload(logical, {
          limits: {
            get maxObjects() {
              throw new Error('boom');
            },
          },
        }),
      /plain object/i
    );

    for (const badSpan of ['true', 1, null, {}]) {
      assert.throws(
        () => encodeVqfObjectPayload(logical, { sourceSpans: badSpan }),
        /sourceSpans/i
      );
    }

    const nullProto = Object.assign(Object.create(null), { maxObjects: 0 });
    assert.throws(
      () =>
        encodeVqfObjectPayload(logical, { limits: Object.create(nullProto) }),
      /plain object/i
    );
    assert.equal(
      encodeVqfObjectPayload(logical, { limits: Object.create(null) })
        .statistics.objectCount,
      1
    );

    for (const key of [
      'maxEntries',
      'maxBytes',
      'maxLogicalBytes',
      'maxPhysicalBytes',
      'maxObjects',
      'maxDigests',
      'maxStrings',
      'maxBlobs',
    ]) {
      assert.throws(
        () => encodeVqfObjectPayload(logical, { limits: { [key]: -0 } }),
        RangeError
      );
      assert.throws(
        () => decodeVqfObjectPayload(encoded, { limits: { [key]: -0 } }),
        RangeError
      );
    }
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('object codec reads intrinsic Uint8Array slots, accepts cross-realm & SharedArrayBuffer bytes, and rejects detached, OOB resizable, or spoofed views', () => {
  const logical = makeLogicalObjectPayload();
  const crossLogical = vm.runInNewContext(
    `new Uint8Array([${Array.from(logical).join(',')}])`
  );
  const encoded = encodeVqfObjectPayload(crossLogical);
  const crossPhysical = vm.runInNewContext(
    `new Uint8Array([${Array.from(encoded.bytes).join(',')}])`
  );
  const decoded = decodeVqfObjectPayload(crossPhysical);
  assert.deepEqual(decoded.logicalPayload, logical);

  const sab = new SharedArrayBuffer(encoded.bytes.byteLength);
  const sabView = new Uint8Array(sab);
  sabView.set(encoded.bytes);
  assert.deepEqual(decodeVqfObjectPayload(sabView).logicalPayload, logical);

  const shadowed = encoded.bytes.slice();
  Object.defineProperty(shadowed, 'length', { value: 0 });
  assert.deepEqual(decodeVqfObjectPayload(shadowed).logicalPayload, logical);

  const ab1 = logical.buffer.slice(0);
  const detachedLogical = new Uint8Array(ab1);
  detachArrayBuffer(ab1);
  assert.throws(() => encodeVqfObjectPayload(detachedLogical), /detached/i);

  const ab2 = encoded.bytes.buffer.slice(0);
  const detachedPhysical = new Uint8Array(ab2);
  detachArrayBuffer(ab2);
  assert.throws(() => decodeVqfObjectPayload(detachedPhysical), /detached/i);

  const rab = new ArrayBuffer(64, { maxByteLength: 128 });
  const oob = new Uint8Array(rab, 32, 16);
  rab.resize(8);
  assert.throws(() => encodeVqfObjectPayload(oob), /detached|out of bounds/i);
  assert.throws(() => decodeVqfObjectPayload(oob), /detached|out of bounds/i);

  const { proxy: revokedBytes, revoke } = Proxy.revocable(logical.slice(), {});
  revoke();
  assert.throws(() => encodeVqfObjectPayload(revokedBytes), /bytes/i);
  assert.throws(() => encodeVqfObjectPayload(new Uint16Array(4)), /bytes/i);
  assert.throws(
    () => decodeVqfObjectPayload(Object.create(Uint8Array.prototype)),
    /bytes/i
  );
});
