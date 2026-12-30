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

  const nullProto = (own) => Object.assign(Object.create(null), own);
  const nullProtoEvidence = [nullProto(validEvidence[0])];
  const nullProtoImage = nullProto(minimalImage);
  const nullProtoTraceInput = nullProto({
    questionDigest: cortexQuestionDigest('what happened?'),
    image: nullProtoImage,
    policy: CORTEX_DEFAULT_POLICY,
    rounds: [],
    selectedIds: ['obj-1'],
    answerRoot: baselineAnswerRoot,
    evidenceRoot: baselineEvidenceRoot,
  });
  const nullProtoSealInput = nullProto({
    format: 'knolo-cortex-trace-1',
    question: 'what happened?',
    questionDigest: cortexQuestionDigest('what happened?'),
    image: nullProtoImage,
    policy: CORTEX_DEFAULT_POLICY,
    rounds: [],
    selectedEvidence: nullProtoEvidence,
    answer: validAnswer,
  });

  assert.equal(cortexEvidenceRoot(nullProtoEvidence), baselineEvidenceRoot);
  assert.equal(cortexTraceRoot(nullProtoTraceInput), baselineTraceRoot);
  const sealed = sealCortexTrace(nullProtoSealInput);
  assert.equal(sealed.receipt.traceRoot, baselineTraceRoot);
  assert.equal(
    Object.prototype.hasOwnProperty.call(sealed.receipt, 'createdAt'),
    false
  );
  assert.equal(Object.prototype.hasOwnProperty.call(sealed, 'karPlan'), false);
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

  // Custom-prototype objects carrying inherited optional fields are rejected fail-closed.
  const inheritedFieldsProto = {
    source: 'injected-source',
    karPlan: { injected: true },
    karEvaluations: [{ injected: true }],
    createdAt: '2099-01-01T00:00:00Z',
    commitDigest: 'sha256-' + 'f'.repeat(64),
    knowledgeRoot: 'sha256-' + '9'.repeat(64),
  };
  const withInherited = (own) =>
    Object.assign(Object.create(inheritedFieldsProto), own);
  assert.throws(
    () => cortexEvidenceRoot([withInherited(validEvidence[0])]),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
  assert.throws(
    () =>
      cortexTraceRoot(
        withInherited({
          questionDigest: cortexQuestionDigest('what happened?'),
          image: minimalImage,
          policy: CORTEX_DEFAULT_POLICY,
          rounds: [],
          selectedIds: ['obj-1'],
          answerRoot: baselineAnswerRoot,
          evidenceRoot: baselineEvidenceRoot,
        })
      ),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
  assert.throws(
    () =>
      sealCortexTrace(
        withInherited({
          format: 'knolo-cortex-trace-1',
          question: 'what happened?',
          questionDigest: cortexQuestionDigest('what happened?'),
          image: minimalImage,
          policy: CORTEX_DEFAULT_POLICY,
          rounds: [],
          selectedEvidence: validEvidence,
          answer: validAnswer,
        })
      ),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
});

test('Cortex root helpers reject built-in objects, prototype-stripped Errors, and revoked Proxies with CortexError', () => {
  const strippedErrorObjProto = Object.assign(
    Object.setPrototypeOf(new Error('boom'), Object.prototype),
    validAnswer
  );
  const strippedErrorNullProto = Object.assign(
    Object.setPrototypeOf(new Error('boom'), null),
    validAnswer
  );
  const spoofedTagError = Object.defineProperty(
    Object.assign(
      Object.setPrototypeOf(new Error('boom'), Object.prototype),
      validAnswer
    ),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const strippedDate = Object.assign(
    Object.setPrototypeOf(new Date(), Object.prototype),
    validAnswer
  );
  const strippedWeakRef = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
    validAnswer
  );
  const strippedPromise = Object.assign(
    Object.setPrototypeOf(Promise.resolve(1), Object.prototype),
    validAnswer
  );
  const revokedObj = Proxy.revocable({ ...validAnswer }, {});
  revokedObj.revoke();
  const revokedArr = Proxy.revocable([...validEvidence], {});
  revokedArr.revoke();

  for (const invalid of [
    new Date(),
    new RegExp('a'),
    new Map(),
    new Set(),
    new Error('boom'),
    strippedErrorObjProto,
    strippedErrorNullProto,
    spoofedTagError,
    strippedDate,
    strippedWeakRef,
    strippedPromise,
    new String('x'),
    revokedObj.proxy,
  ]) {
    assert.throws(
      () => cortexAnswerRoot(invalid),
      (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
    );
    assert.throws(
      () => cortexTraceRoot(invalid),
      (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
    );
    assert.throws(
      () => cortexEvidenceRoot([invalid]),
      (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
    );
  }

  assert.throws(
    () => cortexEvidenceRoot(revokedArr.proxy),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
  assert.throws(
    () =>
      cortexAnswerRoot({
        ...validAnswer,
        citations: revokedArr.proxy,
      }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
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

test('Cortex root helpers reject stripped URL/URLSearchParams/DOMException/MapIterator/SetIterator/Generator/rejected Promise, sparse or mutating rounds, huge sparse arrays in O(1), and 0->-0 mutating length', () => {
  const rejectedPromise = Promise.reject(new Error('probe-reject'));
  rejectedPromise.catch(() => {});
  const evFields = { ...validEvidence[0] };
  for (const exotic of [
    Object.assign(
      Object.setPrototypeOf(new URL('https://example.test'), null),
      evFields
    ),
    Object.assign(
      Object.setPrototypeOf(new URLSearchParams('a=1'), null),
      evFields
    ),
    Object.assign(
      Object.setPrototypeOf(new DOMException('boom'), null),
      evFields
    ),
    Object.assign(Object.setPrototypeOf(new Map().entries(), null), evFields),
    Object.assign(Object.setPrototypeOf(new Set().values(), null), evFields),
    Object.assign(Object.setPrototypeOf((function* () {})(), null), evFields),
    Object.assign(Object.setPrototypeOf(rejectedPromise, null), evFields),
  ]) {
    assert.throws(
      () => cortexEvidenceRoot([exotic]),
      (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
    );
  }

  const baseRootInput = {
    questionDigest: cortexQuestionDigest('q'),
    image: validImage,
    policy: CORTEX_DEFAULT_POLICY,
    selectedIds: ['obj-1'],
    answerRoot: cortexAnswerRoot(validAnswer),
    evidenceRoot: cortexEvidenceRoot(validEvidence),
  };
  // eslint-disable-next-line no-sparse-arrays
  for (const sparseRounds of [
    [{ round: 1 }, , { round: 3 }],
    [, { round: 2 }],
    [{ round: 1 }, ,],
  ]) {
    assert.throws(
      () => cortexTraceRoot({ ...baseRootInput, rounds: sparseRounds }),
      (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
    );
  }

  let roundLenReads = 0;
  const mutRounds = new Proxy([{ round: 1 }], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        roundLenReads += 1;
        return roundLenReads <= 2 ? 1 : 2;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => cortexTraceRoot({ ...baseRootInput, rounds: mutRounds }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );

  const hugeSparse = new Array(10_000_000);
  const start = performance.now();
  assert.throws(
    () => cortexEvidenceRoot(hugeSparse),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
  assert.ok(performance.now() - start < 200);

  let lenReads = 0;
  const negZeroMut = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => cortexEvidenceRoot(negZeroMut),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
});
