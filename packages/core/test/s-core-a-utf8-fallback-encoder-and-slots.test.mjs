import assert from 'node:assert/strict';
import test from 'node:test';
import { getTextEncoder } from '../dist/utils/utf8.js';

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
  });
});

test('fallback TextEncoder matches WHATWG UTF-8 encoding for BMP, astral, and lone surrogate values', () => {
  const native = new TextEncoder();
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
      assert.deepEqual([...te.encode(sample)], [...native.encode(sample)]);
    }
  });
});
