import assert from 'node:assert/strict';
import test from 'node:test';
import {
  citeKnoloReceiptBundle as citeFromTools,
  verifyKnoloReceiptBundle as verifyFromTools,
} from '@knolo/tools';
import {
  citeKnoloReceiptBundle,
  verifyKnoloReceiptBundle,
} from '../dist/index.js';

test('receipt bundle helpers are the tools exports', () => {
  assert.equal(citeKnoloReceiptBundle, citeFromTools);
  assert.equal(verifyKnoloReceiptBundle, verifyFromTools);
});

test('a bad bundle throws and returns no answer', () => {
  const bytes = new TextEncoder().encode('{');
  assert.throws(
    () => citeKnoloReceiptBundle(bytes, new Uint8Array()),
    /invalid JSON/
  );
});
