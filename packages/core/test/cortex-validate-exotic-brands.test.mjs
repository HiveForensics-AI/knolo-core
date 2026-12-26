import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack } from '../dist/index.js';
import {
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
  ]);
  const session = await createCortexSession({ image: bytes });
  return askCortex(session, { question: 'valve', mode: 'find_relevant' });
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

test('validateCortexTrace rejects exotic built-in objects for trace, policy, and receipt', async () => {
  const trace = await makeTrace();

  const exoticTrace = Object.assign(new Date(), trace);
  assert.throws(
    () => validateCortexTrace(exoticTrace),
    (err) => err?.code === 'CORTEX_TRACE_INVALID'
  );

  const reparentedMap = new Map();
  Object.setPrototypeOf(reparentedMap, Object.prototype);
  Object.assign(reparentedMap, trace.policy);
  assert.throws(
    () => validateCortexTrace({ ...trace, policy: reparentedMap }),
    (err) => err?.code === 'CORTEX_TRACE_INVALID'
  );

  const exoticReceipt = Object.assign(new RegExp('a'), trace.rounds[0].queryReceipt);
  const badRoundTrace = structuredClone(trace);
  badRoundTrace.rounds[0].queryReceipt = exoticReceipt;
  assert.throws(
    () => validateCortexTrace(badRoundTrace),
    (err) => err?.code === 'CORTEX_RECEIPT_MISMATCH'
  );
});

test('validateCortexTrace rejects -0 and NaN evidence scores', async () => {
  const trace = await makeTrace();
  assert.ok(trace.selectedEvidence.length > 0);

  const negZero = structuredClone(trace);
  negZero.selectedEvidence[0].score = -0;
  assert.throws(
    () => validateCortexTrace(reseal(negZero)),
    (err) => err?.code === 'CORTEX_TRACE_INVALID'
  );

  const nanScore = structuredClone(trace);
  nanScore.selectedEvidence[0].score = Number.NaN;
  assert.throws(
    () => validateCortexTrace(nanScore),
    (err) => err?.code === 'CORTEX_TRACE_INVALID'
  );
});
