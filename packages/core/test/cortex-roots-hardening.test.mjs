import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cortexAnswerRoot,
  cortexEvidenceRoot,
  cortexQuestionDigest,
  cortexTraceRoot,
  sealCortexTrace,
} from '../dist/cortex/roots.js';

function makeEvidence(overrides = {}) {
  return {
    id: 'e1',
    score: 0.9,
    source: 'doc.md',
    excerpt: 'verified fact',
    sourceDigest: 'sha256-' + '1'.repeat(64),
    ...overrides,
  };
}

function makeAnswer(overrides = {}) {
  return {
    status: 'ANSWERED',
    text: 'The answer is 42.',
    claims: [{ text: '42', evidenceIds: ['e1'] }],
    citations: [{ evidenceId: 'e1', excerpt: 'verified fact' }],
    gaps: [],
    ...overrides,
  };
}

function makeSealInput(overrides = {}) {
  return {
    format: 'knolo-cortex-trace-1',
    question: 'What is the answer?',
    questionDigest: cortexQuestionDigest('What is the answer?'),
    image: { kind: 'v5-image', stateRoot: 'sha256-' + '2'.repeat(64) },
    policy: {
      maxRounds: 2,
      maxCandidatesPerRound: 5,
      maxEvidenceInAnswer: 3,
      requireCitations: true,
      allowSemanticRerank: false,
      allowAbstain: true,
    },
    rounds: [
      {
        round: 1,
        query: 'answer',
        normalizedQuery: 'answer',
        lexicalHitIds: ['e1'],
        selectedIds: ['e1'],
        rejected: [],
        reason: 'initial',
        queryReceipt: {
          kind: 'host-retriever',
          retrieverRoot: 'sha256-' + '3'.repeat(64),
          normalizedQuery: 'answer',
        },
      },
    ],
    selectedEvidence: [makeEvidence()],
    answer: makeAnswer(),
    ...overrides,
  };
}

test('cortexQuestionDigest rejects non-string values including bigint and symbol', () => {
  for (const bad of [null, undefined, 42, {}, 10n, Symbol('q')]) {
    assert.throws(
      () => cortexQuestionDigest(bad),
      /question must be a string/i
    );
  }
});

test('cortexEvidenceRoot rejects non-finite/-0 scores, sparse arrays, inherited properties, and Proxy length traps', () => {
  for (const badScore of [
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    -0,
    '0.9',
    1n,
  ]) {
    assert.throws(
      () => cortexEvidenceRoot([makeEvidence({ score: badScore })]),
      /evidence\[0\]\.score.*finite number/i
    );
  }

  const sparse = [];
  sparse.length = 1;
  assert.throws(() => cortexEvidenceRoot(sparse), /evidence.*sparse/i);

  const inheritedItem = Object.create(makeEvidence());
  assert.throws(
    () => cortexEvidenceRoot([inheritedItem]),
    /evidence\[0\] must be a plain object/i
  );
  const missingExcerpt = {
    id: 'e1',
    score: 0.9,
    sourceDigest: 'sha256-' + '1'.repeat(64),
  };
  assert.throws(
    () => cortexEvidenceRoot([missingExcerpt]),
    /evidence\[0\]\.excerpt.*string/i
  );

  let lenReads = 0;
  const mutatingProxy = new Proxy([makeEvidence()], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 1 : 2;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() => cortexEvidenceRoot(mutatingProxy), /evidence.*length/i);
});

test('cortexAnswerRoot rejects invalid status, sparse arrays, and non-plain objects', () => {
  assert.throws(() => cortexAnswerRoot(null), /answer must be a plain object/i);
  assert.throws(
    () => cortexAnswerRoot(makeAnswer({ status: 'BOGUS' })),
    /answer.status.*valid CortexAnswerStatus/i
  );

  const sparseClaims = [];
  sparseClaims.length = 1;
  assert.throws(
    () => cortexAnswerRoot(makeAnswer({ claims: sparseClaims })),
    /answer.claims.*sparse/i
  );
});

test('cortexTraceRoot rejects reserved keys, bigint/symbol/NaN in karPlan, and malformed inputs', () => {
  const base = makeSealInput();
  const baseTraceInput = {
    questionDigest: base.questionDigest,
    image: base.image,
    policy: base.policy,
    rounds: base.rounds,
    selectedIds: ['e1'],
    answerRoot: cortexAnswerRoot(base.answer),
    evidenceRoot: cortexEvidenceRoot(base.selectedEvidence),
  };

  assert.throws(
    () =>
      cortexTraceRoot({
        ...baseTraceInput,
        karPlan: JSON.parse('{"__proto__":{"polluted":true}}'),
      }),
    /reserved key/i
  );
  assert.throws(
    () =>
      cortexTraceRoot({ ...baseTraceInput, karPlan: { budget: Number.NaN } }),
    /finite number/i
  );
  assert.throws(
    () => cortexTraceRoot({ ...baseTraceInput, karPlan: { count: 1n } }),
    /unsupported value/i
  );
  assert.throws(
    () => cortexTraceRoot({ ...baseTraceInput, karPlan: { tag: Symbol('x') } }),
    /unsupported value/i
  );
});

test('sealCortexTrace prevents TOCTOU getter tampering and isolates returned trace from caller mutations', () => {
  let answerReads = 0;
  const input = makeSealInput();
  Object.defineProperty(input, 'answer', {
    enumerable: true,
    get() {
      answerReads += 1;
      return answerReads === 1
        ? makeAnswer({ text: 'original' })
        : makeAnswer({ text: 'TAMPERED' });
    },
  });

  const sealed = sealCortexTrace(input);
  assert.equal(answerReads, 1);
  assert.equal(sealed.answer.text, 'original');
  assert.equal(cortexAnswerRoot(sealed.answer), sealed.receipt.answerRoot);

  // Mutating caller-owned objects after sealing must not alter the sealed trace.
  const mutableInput = makeSealInput();
  const sealed2 = sealCortexTrace(mutableInput);
  mutableInput.selectedEvidence[0].excerpt = 'MUTATED';
  mutableInput.answer.text = 'MUTATED';
  mutableInput.policy.maxRounds = 999;
  assert.equal(sealed2.selectedEvidence[0].excerpt, 'verified fact');
  assert.equal(sealed2.answer.text, 'The answer is 42.');
  assert.equal(sealed2.policy.maxRounds, 2);
  assert.equal(
    cortexEvidenceRoot(sealed2.selectedEvidence),
    sealed2.receipt.evidenceRoot
  );
  assert.equal(cortexAnswerRoot(sealed2.answer), sealed2.receipt.answerRoot);
});
