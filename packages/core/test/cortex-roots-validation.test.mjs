import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CORTEX_DEFAULT_POLICY,
  CortexError,
  cortexAnswerRoot,
  cortexEvidenceRoot,
  cortexQuestionDigest,
  cortexTraceRoot,
} from '../dist/cortex/index.js';
import { sealCortexTrace } from '../dist/cortex/roots.js';

const validEvidence = [
  {
    id: 'obj-1',
    excerpt: 'sample excerpt',
    score: 1.5,
    sourceDigest: 'sha256-' + 'a'.repeat(64),
  },
];

const validAnswer = {
  status: 'grounded',
  text: 'answer text',
  citations: [{ evidenceId: 'obj-1', excerpt: 'sample excerpt' }],
  claims: [{ text: 'claim', evidenceIds: ['obj-1'] }],
  gaps: [],
};

const validImage = {
  stateRoot: 'sha256-' + 'b'.repeat(64),
  objectRoot: 'sha256-' + 'c'.repeat(64),
  commitDigest: 'sha256-' + 'd'.repeat(64),
  knowledgeRoot: 'sha256-' + 'e'.repeat(64),
};

test('Cortex root helpers ignore prototype-inherited optional fields', () => {
  const baselineEvidenceRoot = cortexEvidenceRoot(validEvidence);
  const baselineAnswerRoot = cortexAnswerRoot(validAnswer);
  const baselineTraceRoot = cortexTraceRoot({
    questionDigest: cortexQuestionDigest('what happened?'),
    image: validImage,
    policy: CORTEX_DEFAULT_POLICY,
    rounds: [],
    selectedIds: ['obj-1'],
    answerRoot: baselineAnswerRoot,
    evidenceRoot: baselineEvidenceRoot,
  });

  Object.defineProperty(Object.prototype, 'source', {
    value: 'injected-source',
    configurable: true,
    writable: true,
  });
  Object.defineProperty(Object.prototype, 'karPlan', {
    value: { injected: true },
    configurable: true,
    writable: true,
  });
  Object.defineProperty(Object.prototype, 'karEvaluations', {
    value: [{ injected: true }],
    configurable: true,
    writable: true,
  });
  Object.defineProperty(Object.prototype, 'createdAt', {
    value: '2099-01-01T00:00:00Z',
    configurable: true,
    writable: true,
  });
  try {
    assert.equal(cortexEvidenceRoot(validEvidence), baselineEvidenceRoot);
    assert.equal(
      cortexTraceRoot({
        questionDigest: cortexQuestionDigest('what happened?'),
        image: validImage,
        policy: CORTEX_DEFAULT_POLICY,
        rounds: [],
        selectedIds: ['obj-1'],
        answerRoot: baselineAnswerRoot,
        evidenceRoot: baselineEvidenceRoot,
      }),
      baselineTraceRoot
    );
    const sealed = sealCortexTrace({
      format: 'knolo-cortex-trace-1',
      question: 'what happened?',
      questionDigest: cortexQuestionDigest('what happened?'),
      image: validImage,
      policy: CORTEX_DEFAULT_POLICY,
      rounds: [],
      selectedEvidence: validEvidence,
      answer: validAnswer,
    });
    assert.equal(sealed.receipt.traceRoot, baselineTraceRoot);
    assert.equal(
      'createdAt' in sealed.receipt &&
        Object.prototype.hasOwnProperty.call(sealed.receipt, 'createdAt'),
      false
    );
    assert.equal(
      Object.prototype.hasOwnProperty.call(sealed, 'karPlan'),
      false
    );
    assert.equal(
      Object.prototype.hasOwnProperty.call(sealed, 'karEvaluations'),
      false
    );
  } finally {
    delete Object.prototype.source;
    delete Object.prototype.karPlan;
    delete Object.prototype.karEvaluations;
    delete Object.prototype.createdAt;
  }
});

test('Cortex root helpers reject non-string questions, sparse arrays, null optional fields, and non-objects with CortexError', () => {
  assert.throws(
    () => cortexQuestionDigest(null),
    (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
  );
  assert.throws(
    () => cortexQuestionDigest(123),
    (err) => err instanceof CortexError && err.code === 'CORTEX_POLICY_INVALID'
  );

  // eslint-disable-next-line no-sparse-arrays
  const sparseEvidence = [validEvidence[0], , validEvidence[0]];
  assert.throws(
    () => cortexEvidenceRoot(sparseEvidence),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
  assert.throws(
    () => cortexEvidenceRoot([{ ...validEvidence[0], source: null }]),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
  assert.throws(
    () => cortexEvidenceRoot([{ ...validEvidence[0], score: Number.NaN }]),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );

  // eslint-disable-next-line no-sparse-arrays
  const sparseIds = ['obj-1', , 'obj-2'];
  assert.throws(
    () =>
      cortexAnswerRoot({
        ...validAnswer,
        claims: [{ text: 'claim', evidenceIds: sparseIds }],
      }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
  assert.throws(
    () => cortexAnswerRoot(null),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );

  assert.throws(
    () =>
      cortexTraceRoot({
        questionDigest: cortexQuestionDigest('q'),
        image: validImage,
        policy: CORTEX_DEFAULT_POLICY,
        rounds: [],
        selectedIds: sparseIds,
        answerRoot: cortexAnswerRoot(validAnswer),
        evidenceRoot: cortexEvidenceRoot(validEvidence),
      }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
  assert.throws(
    () =>
      cortexTraceRoot({
        questionDigest: cortexQuestionDigest('q'),
        image: validImage,
        policy: CORTEX_DEFAULT_POLICY,
        rounds: [],
        selectedIds: ['obj-1'],
        karEvaluations: null,
        answerRoot: cortexAnswerRoot(validAnswer),
        evidenceRoot: cortexEvidenceRoot(validEvidence),
      }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
  assert.throws(
    () => cortexTraceRoot(null),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
});
