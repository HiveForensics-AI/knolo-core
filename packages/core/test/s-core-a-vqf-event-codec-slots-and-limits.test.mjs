import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { canonicalCbor, digestDomain } from '../dist/cbor.js';
import {
  decodeVqfEventPayload,
  encodeVqfEventPayload,
} from '../dist/compression/vqf1/event_codec.js';

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

function makeLogicalEventPayload() {
  const tx = `sha256-${'1'.repeat(64)}`;
  const target = `sha256-${'2'.repeat(64)}`;
  const payload = `sha256-${'3'.repeat(64)}`;
  const identity = {
    version: 1,
    transactionId: tx,
    parents: [],
    actor: 'agent-a',
    actorCounter: 1,
    kind: 'put',
    target,
    payload,
    provenance: { source: 'test' },
  };
  const id = digestDomain('event', canonicalCbor(identity));
  return canonicalCbor([{ id, ...identity }]);
}

test('event codec rejects exotic options/limits, throwing getters, inherited limits, and -0 limits', () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const logical = makeLogicalEventPayload();
    const encoded = encodeVqfEventPayload(logical).bytes;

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
      Object.create({ limits: { maxEvents: 0 } }),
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
      assert.throws(() => encodeVqfEventPayload(logical, bad), /plain object/i);
      assert.throws(() => decodeVqfEventPayload(encoded, bad), /plain object/i);
      assert.throws(
        () => encodeVqfEventPayload(logical, { limits: bad }),
        /plain object/i
      );
      assert.throws(
        () => decodeVqfEventPayload(encoded, { limits: bad }),
        /plain object/i
      );
    }
    assert.equal(stickyRe.lastIndex, 2);

    assert.throws(
      () =>
        encodeVqfEventPayload(logical, {
          get limits() {
            throw new Error('boom');
          },
        }),
      /plain object/i
    );
    assert.throws(
      () =>
        encodeVqfEventPayload(logical, {
          limits: {
            get maxEvents() {
              throw new Error('boom');
            },
          },
        }),
      /plain object/i
    );

    // Custom prototype whose parent is null must be rejected; true null-prototype limits remain accepted.
    const nullProto = Object.assign(Object.create(null), { maxEvents: 0 });
    const inheritedLimits = Object.create(nullProto);
    assert.throws(
      () => encodeVqfEventPayload(logical, { limits: inheritedLimits }),
      /plain object/i
    );
    assert.equal(
      encodeVqfEventPayload(logical, { limits: Object.create(null) }).statistics
        .eventCount,
      1
    );

    // Every -0 limit must throw RangeError.
    for (const key of [
      'maxEntries',
      'maxBytes',
      'maxLogicalBytes',
      'maxPhysicalBytes',
      'maxEvents',
      'maxParents',
      'maxDigests',
      'maxStrings',
    ]) {
      assert.throws(
        () => encodeVqfEventPayload(logical, { limits: { [key]: -0 } }),
        RangeError,
        `encode should reject ${key}: -0`
      );
      assert.throws(
        () => decodeVqfEventPayload(encoded, { limits: { [key]: -0 } }),
        RangeError,
        `decode should reject ${key}: -0`
      );
    }
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('event codec uses intrinsic Uint8Array slots, accepts cross-realm & SharedArrayBuffer bytes, and rejects detached, OOB resizable, or spoofed views', () => {
  const logical = makeLogicalEventPayload();
  const crossLogical = vm.runInNewContext(
    `new Uint8Array([${Array.from(logical).join(',')}])`
  );
  const encoded = encodeVqfEventPayload(crossLogical);
  const crossPhysical = vm.runInNewContext(
    `new Uint8Array([${Array.from(encoded.bytes).join(',')}])`
  );
  const decoded = decodeVqfEventPayload(crossPhysical);
  assert.deepEqual(decoded.logicalPayload, logical);

  const sab = new SharedArrayBuffer(encoded.bytes.byteLength);
  const sabView = new Uint8Array(sab);
  sabView.set(encoded.bytes);
  assert.deepEqual(decodeVqfEventPayload(sabView).logicalPayload, logical);

  // Shadowed .length on Uint8Array must not bypass canonical comparison or decoding.
  const shadowedPhysical = encoded.bytes.slice();
  Object.defineProperty(shadowedPhysical, 'length', { value: 0 });
  assert.deepEqual(
    decodeVqfEventPayload(shadowedPhysical).logicalPayload,
    logical
  );

  // Detached backing buffers must fail cleanly on Node 20 and Node 22.
  const ab1 = logical.buffer.slice(0);
  const detachedLogical = new Uint8Array(ab1);
  detachArrayBuffer(ab1);
  assert.throws(() => encodeVqfEventPayload(detachedLogical), /detached/i);

  const ab2 = encoded.bytes.buffer.slice(0);
  const detachedPhysical = new Uint8Array(ab2);
  detachArrayBuffer(ab2);
  assert.throws(() => decodeVqfEventPayload(detachedPhysical), /detached/i);

  // Shrunk OOB resizable ArrayBuffer views must fail cleanly.
  const rab = new ArrayBuffer(64, { maxByteLength: 128 });
  const oob = new Uint8Array(rab, 32, 16);
  rab.resize(8);
  assert.throws(() => encodeVqfEventPayload(oob), /detached|out of bounds/i);
  assert.throws(() => decodeVqfEventPayload(oob), /detached|out of bounds/i);

  // Non-Uint8Array views and revoked Proxies must be rejected.
  const { proxy: revokedBytes, revoke } = Proxy.revocable(logical.slice(), {});
  revoke();
  assert.throws(() => encodeVqfEventPayload(revokedBytes), /bytes/i);
  assert.throws(() => encodeVqfEventPayload(new Uint16Array(4)), /bytes/i);
  assert.throws(
    () => decodeVqfEventPayload(Object.create(Uint8Array.prototype)),
    /bytes/i
  );
});
