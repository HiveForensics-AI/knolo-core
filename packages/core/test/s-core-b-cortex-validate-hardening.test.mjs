import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack } from '../dist/index.js';
import {
  CortexError,
  askCortex,
  createCortexSession,
  validateCortexTrace,
} from '../dist/cortex/index.js';

async function makeValidTrace() {
  const pack = await buildPack([
    { id: 'doc-1', text: 'Service outages require notice within 24 hours.' },
  ]);
  const session = await createCortexSession({ image: pack });
  return askCortex(session, {
    question: 'When is notice required?',
    mode: 'find_relevant',
  });
}

test('validateCortexTrace rejects exotic built-ins, non-finite/-0 evidence scores, sparse arrays, and bad createdAt', async () => {
  const trace = await makeValidTrace();
  validateCortexTrace(trace);

  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(strippedError, Symbol.toStringTag, { value: 'Object' });
  const argsObj = (function () {
    return arguments;
  })();

  for (const exotic of [
    strippedError,
    argsObj,
    new Date(),
    new Map(),
    Promise.resolve(1),
    new WeakRef({}),
    new FinalizationRegistry(() => {}),
  ]) {
    const withTrace = Object.assign(Object.setPrototypeOf(new Error('t'), null), trace);
    Object.defineProperty(withTrace, Symbol.toStringTag, { value: 'Object' });
    assert.throws(
      () => validateCortexTrace(withTrace),
      (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
    );
    assert.throws(
      () => validateCortexTrace({ ...trace, policy: Object.assign(exotic, trace.policy) }),
      (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
    );
  }

  // Non-finite and -0 evidence scores must be rejected
  for (const badScore of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -0]) {
    assert.throws(
      () =>
        validateCortexTrace({
          ...trace,
          selectedEvidence: [{ ...trace.selectedEvidence[0], score: badScore }],
        }),
      (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
    );
  }

  // Sparse evidence / claims / gaps / karEvaluations rejected
  assert.throws(
    () => validateCortexTrace({ ...trace, selectedEvidence: new Array(1) }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
  assert.throws(
    () => validateCortexTrace({ ...trace, answer: { ...trace.answer, claims: new Array(1) } }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
  assert.throws(
    () => validateCortexTrace({ ...trace, karEvaluations: new Array(10_000_000) }),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );

  // Blank, NUL, or lone-surrogate createdAt rejected
  for (const badCreatedAt of ['   ', '2026\u0000-01-01', '2026\ud800-01-01']) {
    assert.throws(
      () =>
        validateCortexTrace({
          ...trace,
          receipt: { ...trace.receipt, createdAt: badCreatedAt },
        }),
      (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
    );
  }
});

test('validateCortexTrace single-reads policy fields to prevent getter TOCTOU', async () => {
  const trace = await makeValidTrace();
  let reads = 0;
  const policyWithGetter = { ...trace.policy };
  Object.defineProperty(policyWithGetter, 'maxRounds', {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? trace.policy.maxRounds : 9999;
    },
  });
  validateCortexTrace({ ...trace, policy: policyWithGetter });
  assert.equal(reads, 1);
});
