import test from 'node:test';
import assert from 'node:assert/strict';
import { citeReceiptBundle } from '../dist/index.js';

test('citeReceiptBundle rejects forged Uint8Array and ArrayBuffer objects', () => {
  const fakeU8 = Object.create(Uint8Array.prototype);
  const fakeAb = Object.create(ArrayBuffer.prototype);
  assert.throws(() => citeReceiptBundle(fakeU8));
  assert.throws(() => citeReceiptBundle(fakeAb));
});
