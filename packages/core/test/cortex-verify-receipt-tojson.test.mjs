import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack } from '../dist/index.js';
import {
  askCortex,
  cortexAnswerRoot,
  cortexEvidenceRoot,
  cortexTraceRoot,
  createCortexSession,
  verifyCortexAnswer,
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
  return { bytes, trace };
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

test('a receipt with a custom toJSON cannot stand in for the replayed receipt', async () => {
  const { bytes, trace } = await makeTrace();
  const tampered = structuredClone(trace);
  const original = trace.rounds[0].queryReceipt;
  // An array receipt still satisfies readReceipt, but the trace root only
  // hashes array indices, so its properties are not bound. Its own toJSON is
  // then trusted by JSON.stringify during verification.
  const forged = [];
  Object.assign(forged, { ...original, replayHash: `sha256-${'00'.repeat(32)}` });
  forged.toJSON = () => original;
  tampered.rounds[0].queryReceipt = forged;
  const result = await verifyCortexAnswer({
    image: bytes,
    question: tampered.question,
    result: reseal(tampered),
  });
  assert.equal(result.ok, false);
});

test('an untouched trace still verifies', async () => {
  const { bytes, trace } = await makeTrace();
  const result = await verifyCortexAnswer({
    image: bytes,
    question: trace.question,
    result: trace,
  });
  assert.equal(result.ok, true, result.message);
});
