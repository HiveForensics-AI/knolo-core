import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkOrdinal,
  compareBytes,
  decodeString,
  encodeString,
  tableLimits,
  varintSize,
} from '../dist/compression/vqf1/table_utils.js';

test('tableLimits requires plain options, own numeric properties, rejects -0/exotics/revoked Proxies/throwing getters', () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    assert.throws(() => tableLimits(null), TypeError);
    assert.throws(() => tableLimits([]), TypeError);
    const inherited = Object.create({ maxEntries: 1, maxBytes: 1 });
    assert.throws(() => tableLimits(inherited), TypeError);
    assert.deepEqual(tableLimits(Object.create(null)), {
      maxEntries: 1_000_000,
      maxBytes: 64 * 1024 * 1024,
    });
    assert.throws(() => tableLimits({ maxEntries: '10' }), RangeError);
    assert.throws(() => tableLimits({ maxEntries: -0 }), RangeError);
    assert.throws(() => tableLimits({ maxBytes: -0 }), RangeError);

    assert.throws(
      () =>
        tableLimits({
          get maxEntries() {
            throw new Error('boom');
          },
        }),
      TypeError
    );

    const rejected = Promise.reject(new Error('silent'));
    rejected.catch(() => {});
    const strippedErr = Object.assign(new Error('x'), { maxEntries: 10 });
    Object.setPrototypeOf(strippedErr, null);
    const tagSpoofedErr = Object.assign(new Error('x'), { maxEntries: 10 });
    Object.defineProperty(tagSpoofedErr, Symbol.toStringTag, {
      value: 'Object',
      configurable: true,
    });
    Object.setPrototypeOf(tagSpoofedErr, null);
    const argsObj = (function () {
      return arguments;
    })();
    const { proxy: revoked, revoke } = Proxy.revocable({}, {});
    revoke();
    const stickyRe = /abc/g;
    stickyRe.lastIndex = 2;
    for (const exotic of [
      strippedErr,
      tagSpoofedErr,
      argsObj,
      revoked,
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
      ...(typeof process?.getBuiltinModule === 'function'
        ? [Object.setPrototypeOf((async function* () {})(), null)]
        : []),
    ]) {
      assert.throws(() => tableLimits(exotic), TypeError);
    }
    assert.equal(stickyRe.lastIndex, 2);
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('encodeString, varintSize, and checkOrdinal reject invalid bounds and -0', () => {
  for (const limit of [-1, -0, NaN, Infinity, 1.5]) {
    assert.throws(() => encodeString('', limit), RangeError);
    assert.throws(() => encodeString('abc', limit), RangeError);
  }
  assert.deepEqual(encodeString('', 0), new Uint8Array());
  assert.throws(() => varintSize(-0), RangeError);
  assert.throws(() => varintSize(-1), RangeError);
  assert.throws(() => checkOrdinal(-0, 1), RangeError);
  assert.throws(() => checkOrdinal(0, -0), RangeError);
});

test('decodeString and compareBytes reject non-Uint8Array, detached, and OOB resizable buffers', () => {
  const fake = Object.create(Uint8Array.prototype);
  for (const bad of [null, [0x41], 'A', new Uint16Array([0x41]), fake]) {
    assert.throws(() => decodeString(bad), TypeError);
    assert.throws(() => compareBytes(bad, new Uint8Array()), TypeError);
  }
  const buf = new ArrayBuffer(1);
  const view = new Uint8Array(buf);
  structuredClone(buf, { transfer: [buf] });
  assert.throws(() => decodeString(view), TypeError);
  assert.throws(() => compareBytes(view, new Uint8Array()), TypeError);

  const rab = new ArrayBuffer(16, { maxByteLength: 32 });
  const oob = new Uint8Array(rab, 8, 4);
  rab.resize(4);
  assert.throws(() => decodeString(oob), TypeError);
  assert.throws(() => compareBytes(oob, new Uint8Array()), TypeError);

  assert.equal(decodeString(Buffer.from('ok')), 'ok');
  const sab = new SharedArrayBuffer(2);
  const sabView = new Uint8Array(sab);
  sabView.set([0x6f, 0x6b]);
  assert.equal(decodeString(sabView), 'ok');
  assert.equal(compareBytes(sabView, Buffer.from('ok')), 0);
});
