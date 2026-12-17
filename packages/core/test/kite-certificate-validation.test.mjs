import assert from 'node:assert/strict';
import test from 'node:test';
import { KiteError } from '../dist/kite/errors.js';
import { parseKiteCertificate, sameCertificate } from '../dist/kite/certificate.js';

function makeValidCert() {
  return {
    format: 'knolo-kite-certificate-1',
    verdict: 'WARRANTED_IN_SCOPE',
    baseWorld: 'SUPPORTED_CLOSED',
    question: 'Does policy allow export?',
    asOf: null,
    stateRoot: 'sha256-' + 'a'.repeat(64),
    semanticRoot: null,
    invarianceRoot: 'sha256-' + 'b'.repeat(64),
    worldsChecked: 1,
    agrees: true,
    witness: null,
    variantsChecked: 1,
    counterfactualChanges: 0,
    met: ['ob1'],
    unmet: [],
    negativeCollections: [],
    obligationIds: ['ob1'],
    sourcePartitions: ['doc.md'],
  };
}

test('sameCertificate compares certificates independently of property key order', () => {
  const actual = makeValidCert();
  const reordered = {};
  for (const key of Object.keys(actual).sort()) {
    reordered[key] = actual[key];
  }
  assert.equal(sameCertificate(actual, reordered), true);
  assert.equal(sameCertificate(actual, { ...reordered, agrees: false }), false);
});

test('parseKiteCertificate rejects sparse string arrays, unsafe integers, and negative zero counts', () => {
  const sparse = new Array(2);
  sparse[1] = 'ob1';
  assert.throws(
    () => parseKiteCertificate({ ...makeValidCert(), met: sparse }),
    (err) => err instanceof KiteError && err.code === 'KITE_CERTIFICATE_MISMATCH'
  );
  assert.throws(
    () => parseKiteCertificate({ ...makeValidCert(), witness: sparse }),
    (err) => err instanceof KiteError && err.code === 'KITE_CERTIFICATE_MISMATCH'
  );
  assert.throws(
    () => parseKiteCertificate({ ...makeValidCert(), worldsChecked: Number.MAX_SAFE_INTEGER + 1 }),
    (err) => err instanceof KiteError && err.code === 'KITE_CERTIFICATE_MISMATCH'
  );
  assert.throws(
    () => parseKiteCertificate({ ...makeValidCert(), counterfactualChanges: -0 }),
    (err) => err instanceof KiteError && err.code === 'KITE_CERTIFICATE_MISMATCH'
  );
  assert.deepEqual(parseKiteCertificate(makeValidCert()), makeValidCert());
});
