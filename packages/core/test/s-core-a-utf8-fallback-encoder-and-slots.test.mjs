import assert from 'node:assert/strict';
import test from 'node:test';
import { getTextDecoder, getTextEncoder } from '../dist/utils/utf8.js';

function withFallbackEncoder(fn) {
  const origEncoder = globalThis.TextEncoder;
  globalThis.TextEncoder = class {
    constructor() {
      throw new Error('disabled');
    }
  };
  try {
    return fn(getTextEncoder());
  } finally {
    globalThis.TextEncoder = origEncoder;
  }
}

function withFallbackDecoder(fn) {
  const origDecoder = globalThis.TextDecoder;
  globalThis.TextDecoder = class {
    constructor() {
      throw new Error('disabled');
    }
  };
  try {
    return fn(getTextDecoder());
  } finally {
    globalThis.TextDecoder = origDecoder;
  }
}

test('fallback TextEncoder matches WHATWG coercion for undefined, non-string, and symbol inputs', () => {
  const native = new TextEncoder();
  withFallbackEncoder((te) => {
    assert.deepEqual([...te.encode(undefined)], [...native.encode(undefined)]);
    assert.deepEqual([...te.encode()], [...native.encode()]);
    assert.deepEqual([...te.encode(123)], [...native.encode(123)]);
    assert.deepEqual([...te.encode(null)], [...native.encode(null)]);
    assert.deepEqual([...te.encode(true)], [...native.encode(true)]);
    assert.deepEqual(
      [...te.encode({ toString: () => 'ok' })],
      [...native.encode({ toString: () => 'ok' })]
    );
    assert.throws(() => te.encode(Symbol('x')), TypeError);
    assert.throws(() => te.encode(Object.create(null)), TypeError);
  });
});

test('fallback TextEncoder and TextDecoder match WHATWG encoding, OOB resizable buffers, and revoked Proxies', () => {
  const nativeEnc = new TextEncoder();
  const samples = [
    '',
    'hello',
    'caf\u00e9',
    '\u4e2d\u6587',
    '\ud83d\ude80',
    'a\ud800b',
    'a\udfffb',
    '\udc00\ud800',
  ];
  withFallbackEncoder((te) => {
    for (const sample of samples) {
      assert.deepEqual([...te.encode(sample)], [...nativeEnc.encode(sample)]);
    }
  });

  const nativeDec = new TextDecoder();
  withFallbackDecoder((td) => {
    const rab = new ArrayBuffer(16, { maxByteLength: 32 });
    const oobU8 = new Uint8Array(rab, 8, 4);
    const oobDV = new DataView(rab, 8, 4);
    rab.resize(4);
    assert.equal(td.decode(oobU8), nativeDec.decode(oobU8));
    assert.equal(td.decode(oobDV), nativeDec.decode(oobDV));

    const { proxy: revoked, revoke } = Proxy.revocable(
      new Uint8Array([0x61]),
      {}
    );
    revoke();
    assert.throws(() => td.decode(revoked), TypeError);
  });
});
