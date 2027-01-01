import assert from 'node:assert/strict';
import test from 'node:test';
import * as core from '../dist/index.js';
import * as kite from '../dist/kite/index.js';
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

function input(question = RAW_QUESTION) {
  const image = core.createKnowledgeImageV5({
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
      question,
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
  assert.equal(error.path, 'question');
  return true;
}

test('evaluateKiteSession accepts the question exactly as the contract file spells it', async () => {
  const session = createKiteSession(input());
  assert.equal(session.contract.question, QUESTION);
  const implicit = await evaluateKiteSession(session);
  const spellings = [RAW_QUESTION, QUESTION, ' ' + QUESTION, QUESTION + '\r\n', QUESTION.replace(' A ', '\u00a0A '), QUESTION.replace(' A ', '\u3000A\u2028')];
  for (const question of spellings) {
    const result = await evaluateKiteSession(session, { question });
    assert.equal(result.question, QUESTION);
    assert.deepEqual(result, implicit);
  }
});

test('verifyKiteCertificate accepts the contract file question too', async () => {
  const session = createKiteSession(input());
  const { certificate } = await evaluateKiteSession(session);
  assert.notEqual(certificate, null);
  for (const question of [RAW_QUESTION, ' ' + QUESTION + '\r\n']) {
    const verified = await verifyKiteCertificate({ ...input(), question, certificate });
    assert.equal(verified.ok, true, JSON.stringify(verified));
    assert.equal(verified.verdict, certificate.verdict);
  }
});

test('a different question is still rejected', async () => {
  const session = createKiteSession(input());
  for (const question of ['Can contractor B access production?', 'can contractor a access production?', 'Can contractor A access production', 'Can\u200b contractor A access production?', 'Can contractor\u2060 A access production?', '', '   ', 7, 0, false, {}]) {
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

test('the contract question length bound and module surface are unchanged', async () => {
  const word = 'a'.repeat(1999);
  const long = word + ' ' + word + '?';
  assert.equal(long.length, 4000);
  const session = createKiteSession(input('  ' + word + '\n\t' + word + '? '));
  assert.equal(session.contract.question, long);
  assert.equal((await evaluateKiteSession(session, { question: word + '  ' + word + '?' })).question, long);
  assert.throws(() => createKiteSession(input(long + '?')), (error) => {
    assert.equal(error instanceof KiteError, true);
    assert.equal(error.code, 'KITE_CONTRACT_INVALID');
    assert.equal(error.path, 'question');
    return true;
  });
  assert.equal(createKiteSession(input(long)).contract.question, long);
  // The 4001-character bound also holds when the long question is passed to the session.
  await assert.rejects(() => evaluateKiteSession(session, { question: long + '?' }), rejectsMismatch);
  await assert.rejects(() => evaluateKiteSession(session, { question: '  ' + word + '\n\t' + word + '?? ' }), rejectsMismatch);
  // The shared helper stays internal to the KITE modules.
  assert.equal('collapseKiteQuestion' in kite, false);
  assert.equal('collapseKiteQuestion' in core, false);
});

test('evaluateKiteSession reads options.question once', async () => {
  const session = createKiteSession(input());
  let reads = 0;
  const options = {
    get question() {
      reads += 1;
      return reads === 1 ? RAW_QUESTION : 'Can contractor B access production?';
    },
  };
  const result = await evaluateKiteSession(session, options);
  assert.equal(reads, 1);
  assert.equal(result.question, QUESTION);
  let badReads = 0;
  await assert.rejects(
    () =>
      evaluateKiteSession(session, {
        get question() {
          badReads += 1;
          return 7;
        },
      }),
    rejectsMismatch
  );
  assert.equal(badReads, 1);
});
