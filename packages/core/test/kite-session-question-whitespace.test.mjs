import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  KiteError,
  createKiteSession,
  evaluateKiteSession,
  verifyKiteCertificate,
} from '../dist/kite/index.js';

// The contract file spells its question with extra whitespace;
// parseKiteContract stores it as 'Can contractor A access production?'.
const RAW_QUESTION = '  Can  contractor A\taccess\nproduction? ';
const QUESTION = 'Can contractor A access production?';

function input() {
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
  return {
    image: image.bytes,
    contract: {
      format: 'knolo-kite-contract-1',
      question: RAW_QUESTION,
      obligations: [{ id: 'policy', kind: 'authority', term: 'security policy' }],
    },
    rules: {
      format: 'knolo-kite-rules-1',
      proposition: 'contractor access',
      support: [],
      oppose: ['policy'],
      require: [],
      conflicts: [],
      completeness: [],
    },
  };
}

function rejectsMismatch(error) {
  assert.equal(error instanceof KiteError, true);
  assert.equal(error.code, 'KITE_CONTRACT_INVALID');
  assert.equal(error.message, 'Question does not match the contract.');
  return true;
}

test('evaluateKiteSession accepts the question exactly as the contract file spells it', async () => {
  const session = createKiteSession(input());
  assert.equal(session.contract.question, QUESTION);
  const implicit = await evaluateKiteSession(session);
  for (const question of [RAW_QUESTION, QUESTION, ' ' + QUESTION, QUESTION.replace(' A ', '\u00a0A ')]) {
    const result = await evaluateKiteSession(session, { question });
    assert.equal(result.question, QUESTION);
    assert.deepEqual(result, implicit);
  }
});

test('verifyKiteCertificate accepts the contract file question too', async () => {
  const session = createKiteSession(input());
  const { certificate } = await evaluateKiteSession(session);
  assert.notEqual(certificate, null);
  const verified = await verifyKiteCertificate({ ...input(), question: RAW_QUESTION, certificate });
  assert.equal(verified.ok, true, JSON.stringify(verified));
  assert.equal(verified.verdict, certificate.verdict);
});

test('a different question is still rejected', async () => {
  const session = createKiteSession(input());
  for (const question of ['Can contractor B access production?', 'can contractor a access production?', 'Can contractor A access production', '', '   ', 7, {}]) {
    await assert.rejects(() => evaluateKiteSession(session, { question }), rejectsMismatch);
  }
  assert.equal((await evaluateKiteSession(session, { question: null })).question, QUESTION);
  const { certificate } = await evaluateKiteSession(session);
  const verified = await verifyKiteCertificate({ ...input(), question: 'Another question?', certificate });
  assert.deepEqual(verified, {
    ok: false,
    code: 'KITE_CONTRACT_INVALID',
    message: 'Question does not match the contract.',
  });
});
