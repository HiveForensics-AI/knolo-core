import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { buildPack } from '../dist/index.js';
import {
  CortexError,
  askCortex,
  cortexAnswerRoot,
  cortexEvidenceRoot,
  cortexTraceRoot,
  createCortexSession,
  validateCortexTrace,
} from '../dist/cortex/index.js';

async function makeTrace() {
  const bytes = await buildPack([
    { id: 'alpha', text: 'Alpha inspection of the valve passed on Monday.' },
    { id: 'beta', text: 'Beta inspection of the pump failed on Tuesday.' },
  ]);
  const session = await createCortexSession({ image: bytes });
  return askCortex(session, {
    question: 'valve',
    mode: 'find_relevant',
  });
}

function reseal(trace) {
  const answerRoot = cortexAnswerRoot(trace.answer);
  const evidenceRoot = cortexEvidenceRoot(trace.selectedEvidence);
  const traceRoot = cortexTraceRoot({
    questionDigest: trace.questionDigest,
    image: trace.image,
    policy: trace.policy,
    rounds: trace.rounds,
    selectedIds: trace.selectedEvidence.map((item) => item.id),
    karEvaluations: trace.karEvaluations,
    karPlan: trace.karPlan,
    answerRoot,
    evidenceRoot,
  });
  return {
    ...trace,
    receipt: { ...trace.receipt, traceRoot, answerRoot, evidenceRoot },
  };
}

test('validateCortexTrace reads receipt roots, karPlan, policy, rounds, evidence, and answer strictly once into immutable snapshots', async () => {
  const base = reseal({
    ...(await makeTrace()),
    karPlan: { version: 1, depth: 2 },
  });

  let trReads = 0;
  let arReads = 0;
  let erReads = 0;
  let kpReads = 0;
  let kpDepthReads = 0;
  let mrReads = 0;
  let mcReads = 0;
  let meReads = 0;
  let ansTextReads = 0;

  const hostileKarPlan = {
    version: 1,
    get depth() {
      kpDepthReads += 1;
      return kpDepthReads === 1 ? 2 : 9999;
    },
  };

  const hostilePolicy = {
    get maxRounds() {
      mrReads += 1;
      return mrReads === 1 ? base.policy.maxRounds : 999;
    },
    get maxCandidatesPerRound() {
      mcReads += 1;
      return mcReads === 1 ? base.policy.maxCandidatesPerRound : 99999;
    },
    get maxEvidenceInAnswer() {
      meReads += 1;
      return meReads === 1 ? base.policy.maxEvidenceInAnswer : 99999;
    },
    requireCitations: base.policy.requireCitations,
    allowSemanticRerank: base.policy.allowSemanticRerank,
    allowAbstain: base.policy.allowAbstain,
  };

  const hostileReceipt = {
    get traceRoot() {
      trReads += 1;
      return trReads === 1 ? base.receipt.traceRoot : 'FORGED_TRACE_ROOT';
    },
    get answerRoot() {
      arReads += 1;
      return arReads === 1 ? base.receipt.answerRoot : 'FORGED_ANSWER_ROOT';
    },
    get evidenceRoot() {
      erReads += 1;
      return erReads === 1 ? base.receipt.evidenceRoot : 'FORGED_EVIDENCE_ROOT';
    },
  };

  const hostileAnswer = {
    status: base.answer.status,
    get text() {
      ansTextReads += 1;
      return ansTextReads === 1 ? base.answer.text : 'FORGED_ANSWER_TEXT';
    },
    claims: base.answer.claims,
    citations: base.answer.citations,
    gaps: base.answer.gaps,
  };

  const toctouTrace = {
    format: base.format,
    question: base.question,
    questionDigest: base.questionDigest,
    image: base.image,
    policy: hostilePolicy,
    rounds: base.rounds,
    selectedEvidence: base.selectedEvidence,
    answer: hostileAnswer,
    receipt: hostileReceipt,
    get karPlan() {
      kpReads += 1;
      return kpReads === 1 ? hostileKarPlan : { evil: true };
    },
  };

  const validated = validateCortexTrace(toctouTrace);
  assert.equal(trReads, 1);
  assert.equal(arReads, 1);
  assert.equal(erReads, 1);
  assert.equal(kpReads, 1);
  assert.equal(kpDepthReads, 1);
  assert.equal(mrReads, 1);
  assert.equal(mcReads, 1);
  assert.equal(meReads, 1);
  assert.equal(ansTextReads, 1);

  assert.equal(validated.receipt.traceRoot, base.receipt.traceRoot);
  assert.equal(validated.receipt.answerRoot, base.receipt.answerRoot);
  assert.equal(validated.receipt.evidenceRoot, base.receipt.evidenceRoot);
  assert.deepEqual(validated.karPlan, { version: 1, depth: 2 });
  assert.equal(validated.policy.maxRounds, base.policy.maxRounds);
  assert.equal(validated.answer.text, base.answer.text);

  // Mutating original input arrays/objects after validation does not mutate returned snapshot.
  base.rounds[0].query = 'MUTATED';
  base.selectedEvidence[0].excerpt = 'MUTATED';
  base.answer.text = 'MUTATED';
  assert.notEqual(validated.rounds[0].query, 'MUTATED');
  assert.notEqual(validated.selectedEvidence[0].excerpt, 'MUTATED');
  assert.notEqual(validated.answer.text, 'MUTATED');
});

test('validateCortexTrace rejects O(1) sparse [10_000_000] arrays in claims/citations/gaps/karEvaluations/claim.evidenceIds, -0, revoked proxies, and exotics', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const base = await makeTrace();
    const sparseBig = new Array(10_000_000);
    const sparseSmall = [,];

    // Sparse arrays in claims, citations, gaps, claim.evidenceIds, and karEvaluations fail closed in O(1).
    for (const [label, mutated] of [
      [
        'sparse claims 10M',
        { ...base, answer: { ...base.answer, claims: sparseBig } },
      ],
      [
        'sparse claims hole',
        { ...base, answer: { ...base.answer, claims: sparseSmall } },
      ],
      [
        'sparse citations 10M',
        { ...base, answer: { ...base.answer, citations: sparseBig } },
      ],
      [
        'sparse citations hole',
        { ...base, answer: { ...base.answer, citations: sparseSmall } },
      ],
      [
        'sparse gaps 10M',
        { ...base, answer: { ...base.answer, gaps: sparseBig } },
      ],
      [
        'sparse gaps hole',
        { ...base, answer: { ...base.answer, gaps: sparseSmall } },
      ],
      [
        'sparse claim.evidenceIds 10M',
        {
          ...base,
          answer: {
            ...base.answer,
            claims: [{ text: 'c', evidenceIds: sparseBig }],
          },
        },
      ],
      ['sparse karEvaluations 10M', { ...base, karEvaluations: sparseBig }],
      ['sparse karEvaluations hole', { ...base, karEvaluations: sparseSmall }],
    ]) {
      const start = performance.now();
      assert.throws(
        () => validateCortexTrace(mutated),
        (err) =>
          err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID',
        label
      );
      assert.ok(performance.now() - start < 200, `${label} took too long`);
    }

    // Mutating length 0 -> -0 on array rejected via Object.is.
    let lenCalls = 0;
    const mutLenProxy = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          lenCalls += 1;
          return lenCalls === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(
      () => validateCortexTrace({ ...base, karEvaluations: mutLenProxy }),
      (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
    );

    // -0 in policy / evidence score / karPlan rejected.
    assert.throws(
      () =>
        validateCortexTrace({
          ...base,
          selectedEvidence: [{ ...base.selectedEvidence[0], score: -0 }],
        }),
      (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
    );
    assert.throws(
      () => validateCortexTrace({ ...base, karPlan: { weight: -0 } }),
      (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
    );

    // Revoked Proxy, throwing getters, and stripped exotics fail closed with CortexError.
    const NOOP = () => {};
    const strip = (obj) => Object.setPrototypeOf(obj, null);
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    const rejPromise = Promise.reject(new Error('probe'));
    rejPromise.catch(NOOP);

    for (const bad of [
      revoked.proxy,
      strip(new Error('x')),
      strip(new Date()),
      strip(new Map()),
      strip(new Set()),
      strip(new Map()[Symbol.iterator]()),
      strip(new Set()[Symbol.iterator]()),
      ...(typeof process.getBuiltinModule === 'function'
        ? [strip((async function* () {})())]
        : []),
      strip(new WeakRef({})),
      strip(vm.runInNewContext('new WeakRef({})')),
      strip(new FinalizationRegistry(NOOP)),
      strip(rejPromise),
      strip(new URL('https://example.com')),
      strip(new URLSearchParams('a=1')),
      strip(new DOMException('boom')),
      Object.setPrototypeOf(new DOMException('boom'), Object.prototype),
      strip(new AbortController()),
      strip(new AbortController().signal),
      strip(new Blob(['a'])),
      strip(new TextEncoder()),
      strip(new TextDecoder()),
    ]) {
      assert.throws(
        () => validateCortexTrace(bad),
        (err) =>
          err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
      );
      assert.throws(
        () => validateCortexTrace({ ...base, karPlan: bad }),
        (err) =>
          err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
      );
    }

    // Cyclic karPlan rejected cleanly.
    const cyclic = {};
    cyclic.self = cyclic;
    assert.throws(
      () => validateCortexTrace({ ...base, karPlan: cyclic }),
      (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
    );

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('validateCortexTrace rejects non-plain prototype inheritance, handles own get/set/source/createdAt fields, cross-realm JSON traces, non-writable Error.stackTraceLimit, uncached toStringTag, and 17k citations', async () => {
  const base = reseal({
    ...(await makeTrace()),
    karPlan: { version: 1 },
  });

  // 1. Cross-realm JSON.parse trace accepted; foreign class instance rejected.
  const foreignTrace = vm.runInNewContext('JSON.parse(raw)', {
    raw: JSON.stringify(base),
  });
  const validatedForeign = validateCortexTrace(foreignTrace);
  assert.equal(validatedForeign.receipt.traceRoot, base.receipt.traceRoot);
  const foreignClass = vm.runInNewContext('class Box {}; new Box()');
  assert.throws(
    () => validateCortexTrace({ ...base, karPlan: foreignClass }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );

  // 1b. Forged same-realm FakeCtor mimicking Object.prototype shape is rejected.
  const fakeProto = Object.create(null);
  function FakeCtor() {}
  function fakeFnProto() {}
  Object.setPrototypeOf(fakeFnProto, fakeProto);
  Object.setPrototypeOf(FakeCtor, fakeFnProto);
  Object.defineProperty(FakeCtor, 'prototype', {
    value: fakeProto,
    writable: false,
    enumerable: false,
    configurable: false,
  });
  Object.defineProperty(fakeProto, 'constructor', {
    value: FakeCtor,
    writable: true,
    enumerable: false,
    configurable: true,
  });
  Object.defineProperty(fakeProto, 'toString', {
    value: () => '[object Object]',
    writable: true,
    enumerable: false,
    configurable: true,
  });
  Object.defineProperty(fakeProto, 'hasOwnProperty', {
    value: () => true,
    writable: true,
    enumerable: false,
    configurable: true,
  });
  const forged = Object.create(fakeProto);
  assert.throws(
    () => validateCortexTrace({ ...base, karPlan: forged }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );

  // 2. Dynamically added Symbol.toStringTag on a previously cleared object is still rejected.
  const reusablePlan = { version: 1 };
  const firstOk = validateCortexTrace(
    reseal({ ...base, karPlan: reusablePlan })
  );
  assert.deepEqual(firstOk.karPlan, { version: 1 });
  Object.defineProperty(reusablePlan, Symbol.toStringTag, {
    value: 'Spoofed',
    configurable: true,
  });
  assert.throws(
    () => validateCortexTrace(reseal({ ...base, karPlan: reusablePlan })),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );

  // 3. Local prototype inheritance (get/set/source/createdAt) is rejected without invoking setters,
  // and own get/set/source/createdAt fields on local objects validate cleanly.
  const localProto = Object.create(null);
  Object.defineProperty(localProto, 'get', {
    value: () => 'inherited',
    configurable: true,
    enumerable: true,
  });
  Object.defineProperty(localProto, 'set', {
    value: () => {},
    configurable: true,
    enumerable: true,
  });
  Object.defineProperty(localProto, 'source', {
    set() {
      throw new Error('local prototype setter invoked');
    },
    configurable: true,
  });
  Object.defineProperty(localProto, 'createdAt', {
    set() {
      throw new Error('local prototype setter invoked');
    },
    configurable: true,
  });
  const inheritedTrace = Object.assign(Object.create(localProto), base);
  assert.throws(
    () => validateCortexTrace(inheritedTrace),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
  const withOwnFields = reseal({
    ...base,
    karPlan: {
      version: 1,
      get: 'own-get',
      set: 'own-set',
      source: 'own-source',
      createdAt: 'own-created-at',
    },
  });
  const ownFieldsRes = validateCortexTrace(withOwnFields);
  assert.equal(ownFieldsRes.receipt.traceRoot, withOwnFields.receipt.traceRoot);
  assert.deepEqual(ownFieldsRes.karPlan, withOwnFields.karPlan);

  // 4. Non-writable Error.stackTraceLimit does not break validation.
  const origLimitDesc = Object.getOwnPropertyDescriptor(
    Error,
    'stackTraceLimit'
  );
  try {
    Object.defineProperty(Error, 'stackTraceLimit', {
      value: 10,
      writable: false,
      configurable: true,
      enumerable: false,
    });
    const res = validateCortexTrace(
      reseal({ ...base, karPlan: { fresh: 42 } })
    );
    assert.deepEqual(res.karPlan, { fresh: 42 });
  } finally {
    if (origLimitDesc) {
      Object.defineProperty(Error, 'stackTraceLimit', origLimitDesc);
    }
  }

  // 5. 17,000-citation trace validates cleanly and quickly directly.
  const baseCitation = {
    evidenceId: base.selectedEvidence[0].id,
    excerpt: base.selectedEvidence[0].excerpt,
  };
  const big = reseal({
    ...base,
    answer: {
      ...base.answer,
      citations: Array.from({ length: 17_000 }, () => ({ ...baseCitation })),
    },
  });
  const t0 = performance.now();
  const validatedBig = validateCortexTrace(big);
  const dt = performance.now() - t0;
  assert.equal(validatedBig.answer.citations.length, 17_000);
  assert.ok(dt < 5000, `17,000-citation validateCortexTrace took ${dt}ms`);
});
