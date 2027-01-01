import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { KiteError, parseKiteCertificate } from '../dist/kite/index.js';

function reparentCert(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, { format: 'knolo-kite-certificate-1' });
  return obj;
}

test('parseKiteCertificate rejects prototype-stripped and cross-realm exotic built-ins', () => {
  const candidates = [
    reparentCert(new Date(), Object.prototype),
    reparentCert(new Map(), null),
    reparentCert(new WeakRef({}), Object.prototype),
    reparentCert(new FinalizationRegistry(() => {}), null),
    reparentCert(vm.runInNewContext('new Set()'), Object.prototype),
    reparentCert(Object(Symbol('c')), Object.prototype),
    reparentCert(Object(1n), null),
    reparentCert(new Error('e'), Object.prototype),
  ];
  for (const cert of candidates) {
    assert.throws(
      () => parseKiteCertificate(cert),
      (err) =>
        err instanceof KiteError &&
        err.message === 'Certificate must be an object.'
    );
  }
});
