import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack } from '../dist/index.js';
import {
  CORTEX_DEFAULT_POLICY,
  CortexError,
  askCortex,
  cortexAnswerRoot,
  cortexEvidenceRoot,
  cortexQuestionDigest,
  cortexTraceRoot,
  createCortexSession,
  validateCortexTrace,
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
  status: 'ANSWERED',
  text: 'answer text',
  citations: [{ evidenceId: 'obj-1', excerpt: 'sample excerpt' }],
  claims: [{ text: 'claim', evidenceIds: ['obj-1'] }],
  gaps: [],
};

const validImage = {
  kind: 'v5-image',
  stateRoot: 'sha256-' + 'b'.repeat(64),
  commitDigest: 'sha256-' + 'd'.repeat(64),
  knowledgeRoot: 'sha256-' + 'e'.repeat(64),
};

test('Cortex root helpers ignore prototype-inherited optional fields and canonicalize image identity across JSON round-trip', async () => {
  const minimalImage = {
    kind: 'v5-image',
    stateRoot: 'sha256-' + 'b'.repeat(64),
  };
  const baselineEvidenceRoot = cortexEvidenceRoot(validEvidence);
  const baselineAnswerRoot = cortexAnswerRoot(validAnswer);
  const baselineTraceRoot = cortexTraceRoot({
    questionDigest: cortexQuestionDigest('what happened?'),
    image: minimalImage,
    policy: CORTEX_DEFAULT_POLICY,
    rounds: [],
    selectedIds: ['obj-1'],
    answerRoot: baselineAnswerRoot,
    evidenceRoot: baselineEvidenceRoot,
  });

  // Explicit undefined optional image fields must hash identically to omitted keys.
  const explicitUndefImage = {
    kind: 'v5-image',
    stateRoot: 'sha256-' + 'b'.repeat(64),
    commitDigest: undefined,
    knowledgeRoot: undefined,
  };
  assert.equal(
    cortexTraceRoot({
      questionDigest: cortexQuestionDigest('what happened?'),
      image: explicitUndefImage,
      policy: CORTEX_DEFAULT_POLICY,
      rounds: [],
      selectedIds: ['obj-1'],
      answerRoot: baselineAnswerRoot,
      evidenceRoot: baselineEvidenceRoot,
    }),
    baselineTraceRoot
  );

  // Sealing a real trace with explicit undefined optional image fields must survive JSON round-trip validation.
  const pack = await buildPack([
    { id: 'doc-1', text: 'Valve inspection passed on Monday.' },
  ]);
  const session = await createCortexSession({ image: pack });
  const liveTrace = await askCortex(session, {
    question: 'valve inspection',
    mode: 'find_relevant',
  });
  const sealedRoundTrip = sealCortexTrace({
    format: liveTrace.format,
    question: liveTrace.question,
    questionDigest: liveTrace.questionDigest,
    image: {
      kind: liveTrace.image.kind,
      stateRoot: liveTrace.image.stateRoot,
      commitDigest: undefined,
      knowledgeRoot: undefined,
    },
    policy: liveTrace.policy,
    rounds: liveTrace.rounds,
    selectedEvidence: liveTrace.selectedEvidence,
    answer: liveTrace.answer,
  });
  assert.equal(
    Object.prototype.hasOwnProperty.call(sealedRoundTrip.image, 'commitDigest'),
    false
  );
  assert.equal(
    Object.prototype.hasOwnProperty.call(
      sealedRoundTrip.image,
      'knowledgeRoot'
    ),
    false
  );
  const validated = validateCortexTrace(
    JSON.parse(JSON.stringify(sealedRoundTrip))
  );
  assert.equal(validated.receipt.traceRoot, liveTrace.receipt.traceRoot);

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
  Object.defineProperty(Object.prototype, 'commitDigest', {
    value: 'sha256-' + 'f'.repeat(64),
    configurable: true,
    writable: true,
  });
  Object.defineProperty(Object.prototype, 'knowledgeRoot', {
    value: 'sha256-' + '9'.repeat(64),
    configurable: true,
    writable: true,
  });
  try {
    assert.equal(cortexEvidenceRoot(validEvidence), baselineEvidenceRoot);
    assert.equal(
      cortexTraceRoot({
        questionDigest: cortexQuestionDigest('what happened?'),
        image: minimalImage,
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
      image: minimalImage,
      policy: CORTEX_DEFAULT_POLICY,
      rounds: [],
      selectedEvidence: validEvidence,
      answer: validAnswer,
    });
    assert.equal(sealed.receipt.traceRoot, baselineTraceRoot);
    assert.equal(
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
    assert.equal(
      Object.prototype.hasOwnProperty.call(sealed.image, 'commitDigest'),
      false
    );
    assert.equal(
      Object.prototype.hasOwnProperty.call(sealed.image, 'knowledgeRoot'),
      false
    );
  } finally {
    delete Object.prototype.source;
    delete Object.prototype.karPlan;
    delete Object.prototype.karEvaluations;
    delete Object.prototype.createdAt;
    delete Object.prototype.commitDigest;
    delete Object.prototype.knowledgeRoot;
  }
});

test('Cortex root helpers reject non-string questions, sparse arrays, -0 scores, invalid image identity, null optional fields, and non-objects with CortexError', () => {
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
  assert.throws(
    () => cortexEvidenceRoot([{ ...validEvidence[0], score: -0 }]),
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
        image: { ...validImage, kind: 'unknown-kind' },
        policy: CORTEX_DEFAULT_POLICY,
        rounds: [],
        selectedIds: ['obj-1'],
        answerRoot: cortexAnswerRoot(validAnswer),
        evidenceRoot: cortexEvidenceRoot(validEvidence),
      }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
  assert.throws(
    () =>
      cortexTraceRoot({
        questionDigest: cortexQuestionDigest('q'),
        image: { ...validImage, commitDigest: null },
        policy: CORTEX_DEFAULT_POLICY,
        rounds: [],
        selectedIds: ['obj-1'],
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
