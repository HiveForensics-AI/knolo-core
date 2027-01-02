import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack } from '../dist/index.js';
import {
  CortexError,
  askCortex,
  createCortexDossier,
  createCortexSession,
  explainCortexAnswer,
  verifyCortexDossier,
} from '../dist/cortex/index.js';
import {
  cortexEvidenceRoot,
  cortexTraceRoot,
  sealCortexTrace,
} from '../dist/cortex/roots.js';
import { validateCortexTrace } from '../dist/cortex/validate.js';

async function baseTrace() {
  const pack = await buildPack([
    { id: 'doc-1', text: 'Valve inspection passed on Monday.' },
  ]);
  const session = await createCortexSession({ image: pack });
  return askCortex(session, {
    question: 'valve inspection',
    mode: 'find_relevant',
  });
}

test('cortexTraceRoot and sealCortexTrace canonicalize policy fields to match validateCortexTrace', async () => {
  const trace = await baseTrace();
  const baseRootInput = {
    questionDigest: trace.questionDigest,
    image: trace.image,
    rounds: trace.rounds,
    selectedIds: trace.selectedEvidence.map((item) => item.id),
    answerRoot: trace.receipt.answerRoot,
    evidenceRoot: trace.receipt.evidenceRoot,
  };

  const canonicalRoot = cortexTraceRoot({
    ...baseRootInput,
    policy: trace.policy,
  });
  const extraPolicyRoot = cortexTraceRoot({
    ...baseRootInput,
    policy: { ...trace.policy, customLabel: 'strict', optionalNote: undefined },
  });
  assert.equal(extraPolicyRoot, canonicalRoot);

  const sealed = sealCortexTrace({
    format: trace.format,
    question: trace.question,
    questionDigest: trace.questionDigest,
    image: trace.image,
    policy: { ...trace.policy, customLabel: 'strict', optionalNote: undefined },
    rounds: trace.rounds,
    selectedEvidence: trace.selectedEvidence,
    answer: trace.answer,
  });

  const validatedDirect = validateCortexTrace(sealed);
  assert.equal(validatedDirect.receipt.traceRoot, canonicalRoot);

  const roundTripped = JSON.parse(JSON.stringify(sealed));
  const validatedJson = validateCortexTrace(roundTripped);
  assert.equal(validatedJson.receipt.traceRoot, canonicalRoot);

  const dossier = createCortexDossier(sealed);
  assert.equal(verifyCortexDossier(dossier, sealed).ok, true);
  assert.equal(explainCortexAnswer(sealed).question, trace.question);
});

test('sealCortexTrace omits explicit undefined source on selectedEvidence and undefined keys inside karPlan for JSON and dossier parity', async () => {
  const trace = await baseTrace();
  const evidenceWithoutSource = trace.selectedEvidence.map((item) => {
    const { source: _ignored, ...rest } = item;
    return rest;
  });
  const evidenceWithUndefinedSource = evidenceWithoutSource.map((item) => ({
    ...item,
    source: undefined,
  }));
  const expectedEvidenceRoot = cortexEvidenceRoot(evidenceWithoutSource);
  const karPlanWithUndefined = {
    proposition: 'valve.ok',
    asOf: undefined,
    nested: { required: true, optionalFlag: undefined },
    items: [{ id: 'a', note: undefined }],
  };
  const karPlanClean = {
    proposition: 'valve.ok',
    nested: { required: true },
    items: [{ id: 'a' }],
  };

  const cleanRoot = cortexTraceRoot({
    questionDigest: trace.questionDigest,
    image: trace.image,
    policy: trace.policy,
    rounds: trace.rounds,
    selectedIds: evidenceWithoutSource.map((item) => item.id),
    karPlan: karPlanClean,
    answerRoot: trace.receipt.answerRoot,
    evidenceRoot: expectedEvidenceRoot,
  });
  const undefinedRoot = cortexTraceRoot({
    questionDigest: trace.questionDigest,
    image: trace.image,
    policy: trace.policy,
    rounds: trace.rounds,
    selectedIds: evidenceWithUndefinedSource.map((item) => item.id),
    karPlan: karPlanWithUndefined,
    answerRoot: trace.receipt.answerRoot,
    evidenceRoot: expectedEvidenceRoot,
  });
  assert.equal(undefinedRoot, cleanRoot);

  const sealed = sealCortexTrace({
    format: trace.format,
    question: trace.question,
    questionDigest: trace.questionDigest,
    image: trace.image,
    policy: trace.policy,
    rounds: trace.rounds,
    selectedEvidence: evidenceWithUndefinedSource,
    karPlan: karPlanWithUndefined,
    answer: trace.answer,
  });

  assert.equal(
    Object.prototype.hasOwnProperty.call(sealed.selectedEvidence[0], 'source'),
    false
  );
  const validatedDirect = validateCortexTrace(sealed);
  assert.equal(validatedDirect.receipt.traceRoot, cleanRoot);

  const roundTripped = JSON.parse(JSON.stringify(sealed));
  const validatedJson = validateCortexTrace(roundTripped);
  assert.equal(validatedJson.receipt.traceRoot, cleanRoot);

  const dossier = createCortexDossier(sealed);
  assert.equal(verifyCortexDossier(dossier, roundTripped).ok, true);
  assert.equal(explainCortexAnswer(sealed).question, trace.question);

  const cyclic = {};
  cyclic.self = cyclic;
  assert.throws(
    () =>
      cortexTraceRoot({
        questionDigest: trace.questionDigest,
        image: trace.image,
        policy: trace.policy,
        rounds: trace.rounds,
        selectedIds: trace.selectedEvidence.map((item) => item.id),
        karPlan: cyclic,
        answerRoot: trace.receipt.answerRoot,
        evidenceRoot: trace.receipt.evidenceRoot,
      }),
    TypeError
  );
});

test('cortexTraceRoot single-reads policy fields and guards Array.isArray/Object.getPrototypeOf inside try/catch', () => {
  const image = { kind: 'v5-image', stateRoot: 'sha256-' + 'a'.repeat(64) };
  const basePolicy = {
    maxRounds: 2,
    maxCandidatesPerRound: 5,
    maxEvidenceInAnswer: 3,
    requireCitations: true,
    allowSemanticRerank: false,
    allowAbstain: true,
  };
  const answerRoot = 'sha256-' + 'b'.repeat(64);
  const evidenceRoot = 'sha256-' + 'c'.repeat(64);
  const questionDigest = 'sha256-' + 'd'.repeat(64);

  let maxRoundsReads = 0;
  const singleReadPolicy = {
    get maxRounds() {
      maxRoundsReads += 1;
      return 2;
    },
    maxCandidatesPerRound: 5,
    maxEvidenceInAnswer: 3,
    requireCitations: true,
    allowSemanticRerank: false,
    allowAbstain: true,
  };
  const expectedRoot = cortexTraceRoot({
    questionDigest,
    image,
    policy: basePolicy,
    rounds: [],
    selectedIds: [],
    karPlan: { step: 1 },
    answerRoot,
    evidenceRoot,
  });
  const actualRoot = cortexTraceRoot({
    questionDigest,
    image,
    policy: singleReadPolicy,
    rounds: [],
    selectedIds: [],
    karPlan: { step: 1 },
    answerRoot,
    evidenceRoot,
  });
  assert.equal(actualRoot, expectedRoot);
  assert.equal(maxRoundsReads, 1);

  // Proxy whose getPrototypeOf throws on the first call (inside canonicalPolicy/omitUndefinedJson)
  // must be caught by roots.ts instead of leaking out of the canonicalization helpers.
  let policyProtoCalls = 0;
  const throwingOncePolicy = new Proxy(basePolicy, {
    getPrototypeOf(target) {
      policyProtoCalls += 1;
      if (policyProtoCalls === 1) throw new RangeError('proto-trap-boom');
      return Object.getPrototypeOf(target);
    },
  });
  let planProtoCalls = 0;
  const throwingOncePlan = new Proxy(
    { step: 1 },
    {
      getPrototypeOf(target) {
        planProtoCalls += 1;
        if (planProtoCalls === 1) throw new RangeError('proto-trap-boom');
        return Object.getPrototypeOf(target);
      },
    }
  );
  assert.throws(
    () =>
      cortexTraceRoot({
        questionDigest,
        image,
        policy: throwingOncePolicy,
        rounds: [],
        selectedIds: [],
        karPlan: { step: 1 },
        answerRoot,
        evidenceRoot,
      }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
  assert.equal(policyProtoCalls, 1);

  const proxyPlanRoot = cortexTraceRoot({
    questionDigest,
    image,
    policy: basePolicy,
    rounds: [],
    selectedIds: [],
    karPlan: throwingOncePlan,
    answerRoot,
    evidenceRoot,
  });
  assert.equal(proxyPlanRoot, expectedRoot);
  assert.ok(planProtoCalls >= 2);

  // Revoked Proxy fails closed cleanly with CortexError on policy and TypeError on karPlan digest.
  const { proxy: revokedProxy, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(
    () =>
      cortexTraceRoot({
        questionDigest,
        image,
        policy: revokedProxy,
        rounds: [],
        selectedIds: [],
        answerRoot,
        evidenceRoot,
      }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
  assert.throws(
    () =>
      cortexTraceRoot({
        questionDigest,
        image,
        policy: basePolicy,
        rounds: [],
        selectedIds: [],
        karPlan: revokedProxy,
        answerRoot,
        evidenceRoot,
      }),
    TypeError
  );
});

test('cortex roots helpers do not launder null-prototype or prototype-stripped exotic objects into plain Object.prototype records', async () => {
  const trace = await baseTrace();

  const strippedErrorPolicy = Object.assign(
    Object.setPrototypeOf(new Error('policy-boom'), null),
    trace.policy
  );
  const strippedErrorEvidence = Object.assign(
    Object.setPrototypeOf(new Error('evidence-boom'), null),
    trace.selectedEvidence[0],
    { source: undefined }
  );
  const strippedErrorPlan = Object.assign(
    Object.setPrototypeOf(new Error('plan-boom'), null),
    { proposition: 'valve.ok', optionalFlag: undefined }
  );

  assert.throws(
    () =>
      sealCortexTrace({
        format: trace.format,
        question: trace.question,
        questionDigest: trace.questionDigest,
        image: trace.image,
        policy: strippedErrorPolicy,
        rounds: trace.rounds,
        selectedEvidence: trace.selectedEvidence,
        answer: trace.answer,
      }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
  assert.throws(
    () =>
      sealCortexTrace({
        format: trace.format,
        question: trace.question,
        questionDigest: trace.questionDigest,
        image: trace.image,
        policy: trace.policy,
        rounds: trace.rounds,
        selectedEvidence: [strippedErrorEvidence],
        answer: trace.answer,
      }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
  const sealedStrippedPlan = sealCortexTrace({
    format: trace.format,
    question: trace.question,
    questionDigest: trace.questionDigest,
    image: trace.image,
    policy: trace.policy,
    rounds: trace.rounds,
    selectedEvidence: trace.selectedEvidence,
    karPlan: strippedErrorPlan,
    answer: trace.answer,
  });
  assert.equal(sealedStrippedPlan.karPlan, strippedErrorPlan);
  assert.equal(Object.getPrototypeOf(sealedStrippedPlan.karPlan), null);

  // Plain Object.create(null) must also remain untouched rather than being rewritten to Object.prototype.
  const nullProtoPlan = Object.assign(Object.create(null), { step: 1 });
  const sealedNullProto = sealCortexTrace({
    format: trace.format,
    question: trace.question,
    questionDigest: trace.questionDigest,
    image: trace.image,
    policy: trace.policy,
    rounds: trace.rounds,
    selectedEvidence: trace.selectedEvidence,
    karPlan: nullProtoPlan,
    answer: trace.answer,
  });
  assert.equal(sealedNullProto.karPlan, nullProtoPlan);
  assert.equal(Object.getPrototypeOf(sealedNullProto.karPlan), null);

  // Exotic built-in re-parented to Object.prototype must not be laundered into a plain object.
  const reparentedDate = Object.assign(
    Object.setPrototypeOf(new Date('2026-01-01T00:00:00Z'), Object.prototype),
    { step: 1 }
  );
  const sealedDatePlan = sealCortexTrace({
    format: trace.format,
    question: trace.question,
    questionDigest: trace.questionDigest,
    image: trace.image,
    policy: trace.policy,
    rounds: trace.rounds,
    selectedEvidence: trace.selectedEvidence,
    karPlan: reparentedDate,
    answer: trace.answer,
  });
  assert.equal(sealedDatePlan.karPlan, reparentedDate);
  assert.equal(
    Object.prototype.toString.call(sealedDatePlan.karPlan),
    '[object Date]'
  );
});

test('cortex roots helpers reject Symbol.toStringTag-spoofed reparented exotics and bail out of sparse arrays in O(1)', async () => {
  const trace = await baseTrace();

  const spoofErrPolicy = Object.assign(
    Object.setPrototypeOf(new Error('boom'), Object.prototype),
    trace.policy
  );
  Object.defineProperty(spoofErrPolicy, Symbol.toStringTag, {
    value: 'Object',
  });

  const reparentedMapEvidence = Object.assign(
    Object.setPrototypeOf(new Map([['k', 'v']]), Object.prototype),
    trace.selectedEvidence[0],
    { source: undefined }
  );

  const rejectedPromise = Promise.reject(new Error('noop'));
  rejectedPromise.catch(() => {});
  const reparentedPromisePlan = Object.assign(
    Object.setPrototypeOf(rejectedPromise, Object.prototype),
    { step: 1, drop: undefined }
  );
  const reparentedSetPlan = Object.assign(
    Object.setPrototypeOf(new Set([1]), Object.prototype),
    { step: 1, drop: undefined }
  );
  const reparentedWeakRefPlan = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
    { step: 1, drop: undefined }
  );
  const reparentedTaggedMapPlan = Object.assign(
    Object.setPrototypeOf(new Map([['a', 1]]), Object.prototype),
    { step: 1, drop: undefined }
  );
  Object.defineProperty(reparentedTaggedMapPlan, Symbol.toStringTag, {
    value: 'Object',
  });
  const reparentedFinalizationRegistryPlan = Object.assign(
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), Object.prototype),
    { step: 1, drop: undefined }
  );

  assert.throws(
    () =>
      sealCortexTrace({
        format: trace.format,
        question: trace.question,
        questionDigest: trace.questionDigest,
        image: trace.image,
        policy: spoofErrPolicy,
        rounds: trace.rounds,
        selectedEvidence: trace.selectedEvidence,
        answer: trace.answer,
      }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
  assert.throws(
    () =>
      sealCortexTrace({
        format: trace.format,
        question: trace.question,
        questionDigest: trace.questionDigest,
        image: trace.image,
        policy: trace.policy,
        rounds: trace.rounds,
        selectedEvidence: [reparentedMapEvidence],
        answer: trace.answer,
      }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
  const sealedSpoof = sealCortexTrace({
    format: trace.format,
    question: trace.question,
    questionDigest: trace.questionDigest,
    image: trace.image,
    policy: trace.policy,
    rounds: trace.rounds,
    selectedEvidence: trace.selectedEvidence,
    karPlan: reparentedPromisePlan,
    answer: trace.answer,
  });
  assert.equal(sealedSpoof.karPlan, reparentedPromisePlan);

  for (const exoticPlan of [
    reparentedSetPlan,
    reparentedWeakRefPlan,
    reparentedTaggedMapPlan,
    reparentedFinalizationRegistryPlan,
  ]) {
    const sealedExotic = sealCortexTrace({
      format: trace.format,
      question: trace.question,
      questionDigest: trace.questionDigest,
      image: trace.image,
      policy: trace.policy,
      rounds: trace.rounds,
      selectedEvidence: trace.selectedEvidence,
      karPlan: exoticPlan,
      answer: trace.answer,
    });
    assert.equal(sealedExotic.karPlan, exoticPlan);
  }

  // Sparse array in karPlan is left untouched rather than copied.
  const smallSparse = new Array(4);
  smallSparse[3] = { step: 1, drop: undefined };
  const sealedSparse = sealCortexTrace({
    format: trace.format,
    question: trace.question,
    questionDigest: trace.questionDigest,
    image: trace.image,
    policy: trace.policy,
    rounds: trace.rounds,
    selectedEvidence: trace.selectedEvidence,
    karPlan: smallSparse,
    answer: trace.answer,
  });
  assert.equal(sealedSparse.karPlan, smallSparse);
  assert.equal(Object.hasOwn(sealedSparse.karPlan[3], 'drop'), true);

  // Huge sparse array (1e8) bails out on index 0 in O(1) inside omitUndefinedJson without OOM.
  const hugeSparse = [];
  hugeSparse[1e8] = 1;
  const cyclic = {};
  cyclic.self = cyclic;
  const t0 = performance.now();
  assert.throws(
    () =>
      cortexTraceRoot({
        questionDigest: trace.questionDigest,
        image: trace.image,
        policy: trace.policy,
        rounds: trace.rounds,
        selectedIds: trace.selectedEvidence.map((item) => item.id),
        karPlan: { z: hugeSparse, a: cyclic },
        answerRoot: trace.receipt.answerRoot,
        evidenceRoot: trace.receipt.evidenceRoot,
      }),
    TypeError
  );
  assert.ok(performance.now() - t0 < 500);
});
