import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { verifyKnoloReceiptBundleV1 } from '../dist/index.js';

function reparentBundle(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, { version: 'knolo-receipt-bundle-v1' });
  return obj;
}

test('verifyKnoloReceiptBundleV1 rejects prototype-stripped and cross-realm exotic built-ins', () => {
  const candidates = [
    reparentBundle(new Date(), Object.prototype),
    reparentBundle(new Map(), null),
    reparentBundle(new Set(), Object.prototype),
    reparentBundle(new WeakRef({}), Object.prototype),
    reparentBundle(new FinalizationRegistry(() => {}), null),
    reparentBundle(vm.runInNewContext('new Map()'), Object.prototype),
    reparentBundle(Object(Symbol('r')), Object.prototype),
    reparentBundle(Object(1n), null),
    reparentBundle(new Error('e'), Object.prototype),
  ];
  for (const bundle of candidates) {
    assert.throws(
      () => verifyKnoloReceiptBundleV1(bundle, new Uint8Array()),
      /Receipt bundle contains non-plain object/i
    );
  }
});
