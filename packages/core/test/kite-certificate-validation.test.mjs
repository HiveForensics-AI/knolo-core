import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  createKiteSession,
  evaluateKiteSession,
  verifyKiteCertificate,
} from '../dist/kite/index.js';
import { KiteError } from '../dist/kite/errors.js';
import {
  certificateFromResult,
  parseKiteCertificate,
  sameCertificate,
} from '../dist/kite/certificate.js';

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

test('parseKiteCertificate enforces plain records, calendar dates, sha256 roots, non-blank items, and count/witness invariants', () => {
  const isMismatch = (err) =>
    err instanceof KiteError && err.code === 'KITE_CERTIFICATE_MISMATCH';

  // Non-plain object rejected.
  class CustomCert {}
  const custom = Object.assign(new CustomCert(), makeValidCert());
  assert.throws(() => parseKiteCertificate(custom), isMismatch);

  // Calendar dates: invalid rejected, leap date accepted.
  assert.throws(() => parseKiteCertificate({ ...makeValidCert(), asOf: '2026-02-29' }), isMismatch);
  assert.throws(() => parseKiteCertificate({ ...makeValidCert(), asOf: '2026-02-31' }), isMismatch);
  assert.throws(() => parseKiteCertificate({ ...makeValidCert(), asOf: 'not-a-date' }), isMismatch);
  assert.equal(parseKiteCertificate({ ...makeValidCert(), asOf: '2024-02-29' }).asOf, '2024-02-29');

  // Non-sha256 roots rejected.
  assert.throws(() => parseKiteCertificate({ ...makeValidCert(), stateRoot: 'bad' }), isMismatch);
  assert.throws(() => parseKiteCertificate({ ...makeValidCert(), invarianceRoot: 'bad' }), isMismatch);
  assert.throws(() => parseKiteCertificate({ ...makeValidCert(), semanticRoot: 'bad' }), isMismatch);

  // Blank question or list items rejected.
  assert.throws(() => parseKiteCertificate({ ...makeValidCert(), question: '   ' }), isMismatch);
  assert.throws(() => parseKiteCertificate({ ...makeValidCert(), met: ['   '] }), isMismatch);

  // Cross-field count and witness invariants.
  assert.throws(() => parseKiteCertificate({ ...makeValidCert(), worldsChecked: 0, variantsChecked: 0 }), isMismatch);
  assert.throws(() => parseKiteCertificate({ ...makeValidCert(), worldsChecked: 2, variantsChecked: 1 }), isMismatch);
  assert.throws(() => parseKiteCertificate({ ...makeValidCert(), agrees: false, witness: [], counterfactualChanges: 0 }), isMismatch);
  assert.throws(() => parseKiteCertificate({ ...makeValidCert(), agrees: true, witness: ['c1'], counterfactualChanges: 1 }), isMismatch);
  assert.throws(() => parseKiteCertificate({ ...makeValidCert(), agrees: false, witness: ['c1'], counterfactualChanges: 2 }), isMismatch);

  const disagree = parseKiteCertificate({
    ...makeValidCert(),
    agrees: false,
    witness: ['c1'],
    counterfactualChanges: 1,
  });
  assert.deepEqual(disagree.witness, ['c1']);

  // certificateFromResult rejects null inputs and returns null on derivation BOUND_EXCEEDED.
  assert.throws(() => certificateFromResult(null, null), isMismatch);
  assert.equal(
    certificateFromResult(
      { verdict: 'WARRANTED_IN_SCOPE' },
      { verdict: 'BOUND_EXCEEDED', baseWorld: 'SUPPORTED_CLOSED', invarianceRoot: 'sha256-' + 'b'.repeat(64) }
    ),
    null
  );
});

test('a certificate issued with an asOf in years 0000-0099 verifies', async () => {
  const image = createKnowledgeImageV5({
    actor: 'kite-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from('The security policy forbids contractor access.\n'),
        meta: { source: 'policy.md' },
      },
    ],
  });
  const contract = {
    format: 'knolo-kite-contract-1',
    question: 'Can contractor A access production?',
    obligations: [{ id: 'policy', kind: 'authority', term: 'security policy' }],
  };
  const rules = {
    format: 'knolo-kite-rules-1',
    proposition: 'contractor access',
    support: [],
    oppose: ['policy'],
    require: [],
    conflicts: [],
    completeness: [],
  };
  for (const asOf of ['0050-06-15', '0099-12-31']) {
    const session = createKiteSession({ image: image.bytes, contract, rules });
    const result = await evaluateKiteSession(session, { asOf });
    assert.equal(result.certificate.asOf, asOf);
    const verified = await verifyKiteCertificate({
      image: image.bytes,
      contract,
      rules,
      asOf,
      certificate: result.certificate,
    });
    assert.equal(verified.ok, true, JSON.stringify(verified));
  }
  assert.equal(
    parseKiteCertificate({ ...makeValidCert(), asOf: '0000-02-29' }).asOf,
    '0000-02-29'
  );
  assert.throws(
    () => parseKiteCertificate({ ...makeValidCert(), asOf: '0050-02-29' }),
    (err) =>
      err instanceof KiteError && err.code === 'KITE_CERTIFICATE_MISMATCH'
  );
});
