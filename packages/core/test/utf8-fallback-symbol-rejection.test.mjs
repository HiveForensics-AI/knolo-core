import assert from 'node:assert/strict';
import test from 'node:test';
import { getTextEncoder } from '../dist/utils/utf8.js';

test('fallback TextEncoder throws TypeError on Symbol input like native TextEncoder', () => {
  const NativeTextEncoder = globalThis.TextEncoder;
  assert.throws(() => new NativeTextEncoder().encode(Symbol('x')), TypeError);

  globalThis.TextEncoder = undefined;
  let fallback;
  try {
    fallback = getTextEncoder();
  } finally {
    globalThis.TextEncoder = NativeTextEncoder;
  }

  assert.throws(() => fallback.encode(Symbol('x')), TypeError);
  assert.deepEqual(Array.from(fallback.encode(undefined)), []);
  assert.deepEqual(
    Array.from(fallback.encode(null)),
    Array.from(new NativeTextEncoder().encode(null))
  );
});
