import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KiteError,
  parseKiteCertificate,
  parseKiteContract,
} from '../dist/kite/index.js';

function makeValidContract() {
  return {
    format: 'knolo-kite-contract-1',
    question: 'Does policy allow export?',
    obligations: [{ id: 'policy', kind: 'evidence', term: 'policy allow' }],
  };
}

function makeValidCertificate() {
  return {
    format: 'knolo-kite-certificate-1',
    verdict: 'WARRANTED_IN_SCOPE',
    baseWorld: 'SUPPORTED_CLOSED',
    question: 'Does policy allow export?',
    asOf: null,
    stateRoot: `sha256-${'a'.repeat(64)}`,
    semanticRoot: null,
    invarianceRoot: `sha256-${'b'.repeat(64)}`,
    worldsChecked: 1,
    agrees: true,
    witness: null,
    variantsChecked: 1,
    counterfactualChanges: 0,
    met: ['policy'],
    unmet: [],
    negativeCollections: [],
    obligationIds: ['policy'],
    sourcePartitions: ['doc.md'],
  };
}

test('parseKiteContract rejects sparse obligations and comma-joined own keys paired with inherited fields', () => {
  assert.equal(parseKiteContract(makeValidContract()).obligations.length, 1);

  const sparse = new Array(1);
  assert.throws(
    () => parseKiteContract({ ...makeValidContract(), obligations: sparse }),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  const commaContract = Object.assign(
    Object.create({
      format: 'knolo-kite-contract-1',
      obligations: [{ id: 'policy', kind: 'evidence', term: 'policy allow' }],
    }),
    { 'format,obligations': 'x', question: 'Does policy allow export?' }
  );
  assert.throws(
    () => parseKiteContract(commaContract),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  const commaObligation = Object.assign(
    Object.create({ id: 'policy', kind: 'evidence' }),
    { 'id,kind': 'x', term: 'policy allow' }
  );
  assert.throws(
    () =>
      parseKiteContract({
        ...makeValidContract(),
        obligations: [commaObligation],
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
});

test('parseKiteCertificate rejects comma-joined own keys paired with inherited fields', () => {
  const cert = makeValidCertificate();
  assert.equal(parseKiteCertificate(cert).verdict, 'WARRANTED_IN_SCOPE');

  const forged = Object.assign(
    Object.create({ agrees: true, asOf: null }),
    cert
  );
  delete forged.agrees;
  delete forged.asOf;
  forged['agrees,asOf'] = 'x';
  assert.throws(
    () => parseKiteCertificate(forged),
    (err) => err instanceof KiteError && err.code === 'KITE_CERTIFICATE_MISMATCH'
  );
});
