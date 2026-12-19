import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  createKiteSession,
  evaluateKiteSession,
  verifyKiteCertificate,
} from '../dist/kite/index.js';

test('verifyKiteCertificate rejects prototype-inherited inputs, arrays, and question: null', async () => {
  const image = createKnowledgeImageV5({
    actor: 'kite-verify-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from('contractor exception granted\n'),
        meta: { source: 'exceptions.md' },
      },
      {
        kind: 'chunk',
        bytes: Buffer.from('contractor approval signed\n'),
        meta: { source: 'approvals.md' },
      },
    ],
  });
  const contract = {
    format: 'knolo-kite-contract-1',
    question: 'Can contractor A access production?',
    obligations: [
      { id: 'exception', kind: 'qualification', term: 'contractor exception' },
      { id: 'approval', kind: 'evidence', term: 'contractor approval' },
    ],
  };
  const rules = {
    format: 'knolo-kite-rules-1',
    proposition: 'contractor access',
    support: ['exception'],
    oppose: [],
    require: ['approval'],
    conflicts: [],
    completeness: [],
  };
  const session = createKiteSession({ image: image.bytes, contract, rules });
  const evaluated = await evaluateKiteSession(session);
  assert.ok(evaluated.certificate);

  const validInput = {
    image: image.bytes,
    contract,
    rules,
    certificate: evaluated.certificate,
  };
  assert.equal((await verifyKiteCertificate(validInput)).ok, true);

  // Prototype-inherited input must fail closed.
  const inherited = await verifyKiteCertificate(Object.create(validInput));
  assert.equal(inherited.ok, false);
  assert.equal(inherited.code, 'KITE_CERTIFICATE_MISMATCH');

  // Array input with attached properties must fail closed.
  const asArray = await verifyKiteCertificate(Object.assign([], validInput));
  assert.equal(asArray.ok, false);
  assert.equal(asArray.code, 'KITE_CERTIFICATE_MISMATCH');

  // question: null must not silently coerce to contract.question.
  const nullQuestion = await verifyKiteCertificate({
    ...validInput,
    question: null,
  });
  assert.equal(nullQuestion.ok, false);
  assert.equal(nullQuestion.code, 'KITE_CONTRACT_INVALID');
});
