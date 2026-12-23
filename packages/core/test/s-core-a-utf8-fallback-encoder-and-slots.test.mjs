import assert from 'node:assert/strict';
import test from 'node:test';
import { getTextDecoder, getTextEncoder } from '../dist/utils/utf8.js';

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

function withFallbackCodecs(fn) {
  const origDecoder = globalThis.TextDecoder;
  const origEncoder = globalThis.TextEncoder;
  globalThis.TextDecoder = class {
    constructor() {
      throw new Error('disabled');
    }
  };
  globalThis.TextEncoder = class {
    constructor() {
      throw new Error('disabled');
    }
  };
  try {
    return fn(getTextDecoder(), getTextEncoder());
  } finally {
    globalThis.TextDecoder = origDecoder;
    globalThis.TextEncoder = origEncoder;
  }
}

test('fallback TextEncoder matches WHATWG coercion for undefined and non-string inputs', () => {
  withFallbackCodecs((_td, te) => {
    assert.deepEqual([...te.encode(undefined)], []);
    assert.deepEqual([...te.encode()], []);
    assert.deepEqual([...te.encode(123)], [49, 50, 51]);
    assert.deepEqual([...te.encode(null)], [110, 117, 108, 108]);
    assert.deepEqual([...te.encode(true)], [116, 114, 117, 101]);
    assert.deepEqual([...te.encode({ toString: () => 'ok' })], [111, 107]);
  });
});

test('fallback TextDecoder reads intrinsic buffer slots, handles ArrayBuffer/DataView/detached views, and rejects non-buffers', () => {
  withFallbackCodecs((td, te) => {
    assert.equal(td.decode(undefined), '');
    const bytes = te.encode('hello');
    assert.equal(td.decode(bytes.buffer), 'hello');
    assert.equal(td.decode(new DataView(bytes.buffer, 1, 3)), 'ell');

    // Shadowed length/byteOffset on Uint8Array must be bypassed via intrinsic slots.
    const shadowed = bytes.slice();
    Object.defineProperty(shadowed, 'length', { value: 0 });
    Object.defineProperty(shadowed, 'byteOffset', { value: 99 });
    assert.equal(td.decode(shadowed), 'hello');

    // Detached ArrayBuffer and detached Uint8Array decode cleanly as empty on Node 20 and Node 22.
    const ab = bytes.buffer.slice(0);
    const view = new Uint8Array(ab);
    detachArrayBuffer(ab);
    assert.equal(td.decode(view), '');
    assert.equal(td.decode(ab), '');

    // Non-buffer inputs throw TypeError.
    for (const bad of [null, 'hello', [65, 66], { length: 2, 0: 65, 1: 66 }]) {
      assert.throws(() => td.decode(bad), TypeError);
    }
  });
});
