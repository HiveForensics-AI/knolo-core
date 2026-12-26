import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  KITE_CHANGES_FORMAT,
  KITE_CONTRACT_FORMAT,
  KITE_RULES_FORMAT,
  KiteError,
  createKiteSession,
  evaluateKiteSession,
} from '../dist/kite/index.js';

const enc = new TextEncoder();
const IMAGE = createKnowledgeImageV5({
  actor: 'kite-session-utf16-test',
  sequence: 1,
  objects: [
    {
      kind: 'chunk',
      bytes: enc.encode('Release checklist verified by security.'),
      meta: { source: 'release.md' },
    },
  ],
}).bytes;

function makeContract(question = 'Is the release verified?') {
  return {
    format: KITE_CONTRACT_FORMAT,
    question,
    obligations: [{ id: 'ob-1', kind: 'evidence', term: 'verified' }],
  };
}

function makeRules(proposition = 'release verified') {
  return {
    format: KITE_RULES_FORMAT,
    proposition,
    support: ['ob-1'],
    oppose: [],
    require: [],
    conflicts: [],
    completeness: [],
  };
}

test('createKiteSession and evaluateKiteSession reject NUL bytes and lone UTF-16 surrogates in question and proposition', async () => {
  for (const bad of ['bad\u0000text', 'bad\uD800text', 'bad\uDC00text']) {
    assert.throws(
      () =>
        createKiteSession({
          image: IMAGE,
          contract: makeContract(bad),
          rules: makeRules(),
        }),
      (err) =>
        err instanceof KiteError &&
        err.code === 'KITE_CONTRACT_INVALID' &&
        err.path === 'question'
    );

    assert.throws(
      () =>
        createKiteSession({
          image: IMAGE,
          contract: makeContract(),
          rules: makeRules(bad),
        }),
      (err) =>
        err instanceof KiteError &&
        err.code === 'KITE_RULES_INVALID' &&
        err.path === 'rules.proposition'
    );
  }

  // Tampered session fields are also caught during snapshotSession (including on BOUND_EXCEEDED paths).
  const changes = {
    format: KITE_CHANGES_FORMAT,
    changes: [
      { id: 'c1', kind: 'retract', obligationId: 'ob-1' },
      { id: 'c2', kind: 'amend', obligationId: 'ob-1' },
    ],
  };
  const session = createKiteSession({
    image: IMAGE,
    contract: makeContract(),
    rules: makeRules(),
    changes,
    bounds: { maxVariants: 1, maxCounterfactualChanges: 2 },
  });
  session.contract.question = 'tampered\uD800question';
  await assert.rejects(
    () => evaluateKiteSession(session),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_CONTRACT_INVALID' &&
      err.path === 'question'
  );

  // Valid astral Unicode surrogate pairs remain accepted.
  const astralSession = createKiteSession({
    image: IMAGE,
    contract: makeContract('Is release \uD83D\uDE80 verified?'),
    rules: makeRules('release \uD83D\uDE80 verified'),
  });
  const astralResult = await evaluateKiteSession(astralSession);
  assert.equal(astralResult.verdict, 'WARRANTED_IN_SCOPE');
  assert.equal(astralResult.question, 'Is release \uD83D\uDE80 verified?');
});

test('createKiteSession and evaluateKiteSession wrap throwing nested getters as KiteError and reject shrunk RAB views', async () => {
  const throwingContract = {
    format: KITE_CONTRACT_FORMAT,
    get question() {
      throw new TypeError('contract-getter-boom');
    },
    obligations: [{ id: 'ob-1', kind: 'evidence', term: 'verified' }],
  };
  assert.throws(
    () =>
      createKiteSession({
        image: IMAGE,
        contract: throwingContract,
        rules: makeRules(),
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  const throwingRules = {
    format: KITE_RULES_FORMAT,
    get proposition() {
      throw new TypeError('rules-getter-boom');
    },
    support: ['ob-1'],
    oppose: [],
    require: [],
    conflicts: [],
    completeness: [],
  };
  assert.throws(
    () =>
      createKiteSession({
        image: IMAGE,
        contract: makeContract(),
        rules: throwingRules,
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );

  const rab = new ArrayBuffer(IMAGE.byteLength + 16, {
    maxByteLength: IMAGE.byteLength + 32,
  });
  const view = new Uint8Array(rab, 16, IMAGE.byteLength);
  view.set(IMAGE);
  rab.resize(8);
  assert.throws(
    () =>
      createKiteSession({
        image: view,
        contract: makeContract(),
        rules: makeRules(),
      }),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_IMAGE_INVALID' &&
      !/missing legacy header/i.test(err.message)
  );
});
