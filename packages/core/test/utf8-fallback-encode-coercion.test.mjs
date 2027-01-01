import test from 'node:test';
import assert from 'node:assert/strict';
import { getTextEncoder } from '../dist/utils/utf8.js';

test('fallback TextEncoder matches WHATWG coercion for undefined and non-string inputs', () => {
  const orig = globalThis.TextEncoder;
  try {
    globalThis.TextEncoder = function Broken() { throw new Error('unavailable'); };
    const enc = getTextEncoder();
    assert.deepEqual(Array.from(enc.encode(undefined)), []);
    assert.deepEqual(Array.from(enc.encode(null)), [110, 117, 108, 108]);
    assert.deepEqual(Array.from(enc.encode(42)), [52, 50]);
    assert.deepEqual(Array.from(enc.encode('ok')), [111, 107]);
  } finally {
    globalThis.TextEncoder = orig;
  }
});
