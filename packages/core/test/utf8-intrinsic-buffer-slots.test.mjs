import assert from 'node:assert/strict';
import test from 'node:test';
import { getTextDecoder } from '../dist/utils/utf8.js';

function createFallbackDecoder() {
  const NativeDecoder = globalThis.TextDecoder;
  globalThis.TextDecoder = function () {
    throw new TypeError('TextDecoder unavailable');
  };
  try {
    return getTextDecoder();
  } finally {
    globalThis.TextDecoder = NativeDecoder;
  }
}

const decoder = createFallbackDecoder();

test('fallback decoder ignores shadowed length, byteLength, byteOffset, and buffer properties', () => {
  const backing = new Uint8Array([0x78, 0x61, 0x62, 0x79]);
  const sub = backing.subarray(1, 3);
  const customProto = Object.create(Uint8Array.prototype);
  Object.defineProperties(customProto, {
    length: { get: () => 10 },
    byteLength: { get: () => 0 },
    byteOffset: { get: () => 0 },
    buffer: { get: () => new ArrayBuffer(0) },
  });
  Object.setPrototypeOf(sub, customProto);
  assert.equal(decoder.decode(sub), 'ab');

  const truncated = new Uint8Array([0x63, 0x64]);
  Object.defineProperty(truncated, 'length', { value: 0 });
  assert.equal(decoder.decode(truncated), 'cd');
});

test('fallback decoder reads raw bytes from Int8Array, Uint16Array, DataView, ArrayBuffer, and SharedArrayBuffer', () => {
  assert.equal(decoder.decode(new Int8Array([-1, 0x61])), '\uFFFDa');
  const pair = new Uint8Array([0x61, 0x62]);
  const u16 = new Uint16Array(pair.buffer);
  assert.equal(decoder.decode(u16), 'ab');

  const view = new DataView(
    new Uint8Array([0x00, 0x63, 0x64, 0x00]).buffer,
    1,
    2
  );
  assert.equal(decoder.decode(view), 'cd');
  assert.equal(decoder.decode(new Uint8Array([0x65, 0x66]).buffer), 'ef');

  const sab = new SharedArrayBuffer(2);
  new Uint8Array(sab).set([0x67, 0x68]);
  assert.equal(decoder.decode(sab), 'gh');
  assert.equal(decoder.decode(new Uint8Array(sab)), 'gh');
});

test('fallback decoder handles undefined and detached buffers like TextDecoder', () => {
  assert.equal(decoder.decode(undefined), '');

  const u8 = new Uint8Array([0x61, 0x62]);
  structuredClone(u8.buffer, { transfer: [u8.buffer] });
  assert.equal(decoder.decode(u8), '');

  const dv = new DataView(new Uint8Array([0x61]).buffer);
  structuredClone(dv.buffer, { transfer: [dv.buffer] });
  assert.equal(decoder.decode(dv), '');

  const ab = new Uint8Array([0x61]).buffer;
  structuredClone(ab, { transfer: [ab] });
  assert.equal(decoder.decode(ab), '');
});

test('fallback decoder rejects Proxy, plain arrays, array-likes, null, and primitives', () => {
  const proxied = new Proxy(new Uint8Array([0x61]), {});
  for (const invalid of [
    proxied,
    [0x61],
    { 0: 0x61, length: 1 },
    null,
    'abc',
    123,
  ]) {
    assert.throws(() => decoder.decode(invalid), TypeError);
  }
});
