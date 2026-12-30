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
    { id: 'beta', text: 'Beta inspection of the pump failed on Tuesday.' },
  ]);
  const session = await createCortexSession({ image: bytes });
  const trace = await askCortex(session, {
    question: 'valve',
    mode: 'find_relevant',
  });
  return trace;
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

function isTraceInvalid(error) {
  return error?.code === 'CORTEX_TRACE_INVALID';
}

test('a sparse rounds array is rejected', async () => {
  const trace = await makeTrace();
  const resealed = reseal({ ...trace, rounds: [trace.rounds[0], null] });
  const sparse = { ...resealed, rounds: [trace.rounds[0], ,] };
  assert.throws(() => validateCortexTrace(sparse), isTraceInvalid);
});

test('a sparse lexicalHitIds array is rejected', async () => {
  const trace = await makeTrace();
  const sparse = structuredClone(trace);
  sparse.rounds[0].lexicalHitIds = [, trace.rounds[0].lexicalHitIds[0]];
  assert.throws(() => validateCortexTrace(reseal(sparse)), isTraceInvalid);
});

test('a sparse selectedIds array is rejected', async () => {
  const trace = await makeTrace();
  const sparse = structuredClone(trace);
  sparse.rounds[0].selectedIds = [, trace.rounds[0].selectedIds[0]];
  assert.throws(() => validateCortexTrace(reseal(sparse)), isTraceInvalid);
});

test('an array query receipt is rejected', async () => {
  const trace = await makeTrace();
  const receipt = [];
  Object.assign(receipt, trace.rounds[0].queryReceipt);
  const tampered = reseal({
    ...trace,
    rounds: [{ ...trace.rounds[0], queryReceipt: receipt }],
  });
  assert.throws(
    () => validateCortexTrace(tampered),
    (error) => error?.code === 'CORTEX_RECEIPT_MISMATCH'
  );
});

test('validation returns the receipt it checked, not a later read', async () => {
  const trace = await makeTrace();
  const forged = { ...trace.receipt, traceRoot: `sha256-${'00'.repeat(32)}` };
  let reads = 0;
  const hybrid = {
    ...trace,
    get receipt() {
      return reads++ === 0 ? trace.receipt : forged;
    },
  };
  const validated = validateCortexTrace(hybrid);
  assert.equal(validated.receipt.traceRoot, trace.receipt.traceRoot);
});
