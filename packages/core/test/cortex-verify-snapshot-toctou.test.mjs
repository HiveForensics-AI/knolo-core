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

async function makeFixture() {
  const bytes = await buildPack([
    { id: 'alpha', text: 'Alpha inspection of the valve passed on Monday.' },
    { id: 'beta', text: 'Beta inspection of the pump failed on Tuesday.' },
  ]);
  const session = await createCortexSession({ image: bytes });
  const trace = await askCortex(session, {
    question: 'valve inspection',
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

test('verifyCortexAnswer snapshots the trace so getters cannot swap rounds or evidence after validation', async () => {
  const { bytes, trace } = await makeFixture();
  const forged = structuredClone(trace);
  forged.rounds[0].query = 'nonexistent-query-term';
  forged.rounds[0].normalizedQuery = 'nonexistent-query-term';
  forged.rounds[0].queryReceipt.normalizedQuery = 'nonexistent-query-term';
  forged.answer = {
    ...forged.answer,
    text: 'Forged answer that was never bound to the replayed rounds.',
  };
  const sealedForged = reseal(forged);

  let roundReads = 0;
  let evidenceReads = 0;
  const liveTrace = { ...sealedForged };
  Object.defineProperty(liveTrace, 'rounds', {
    enumerable: true,
    get() {
      roundReads += 1;
      return roundReads === 1 ? sealedForged.rounds : trace.rounds;
    },
  });
  Object.defineProperty(liveTrace, 'selectedEvidence', {
    enumerable: true,
    get() {
      evidenceReads += 1;
      return evidenceReads === 1
        ? sealedForged.selectedEvidence
        : trace.selectedEvidence;
    },
  });

  const result = await verifyCortexAnswer({
    image: bytes,
    question: trace.question,
    result: liveTrace,
  });
  assert.equal(result.ok, false);
  assert.equal(roundReads, 1);
  assert.equal(evidenceReads, 1);
});

test('verifyCortexAnswer isolates the trace from mutations during async retriever execution', async () => {
  const bytes = await buildPack([
    { id: 'alpha', text: 'Alpha inspection of the valve passed on Monday.' },
    { id: 'beta', text: 'Beta inspection of the pump failed on Tuesday.' },
  ]);
  const retriever = () => ({ hits: [{ id: 'block:0', score: 1 }] });
  const session = await createCortexSession({ image: bytes, retriever });
  const trace = await askCortex(session, {
    question: 'valve inspection',
    mode: 'find_relevant',
  });

  const mutableTrace = structuredClone(trace);
  const forgedRoot = `sha256-${'ff'.repeat(32)}`;
  const mutatingRetriever = async (req) => {
    mutableTrace.receipt.traceRoot = forgedRoot;
    mutableTrace.selectedEvidence[0].excerpt = 'mutated after validate';
    return retriever(req);
  };

  const result = await verifyCortexAnswer({
    image: bytes,
    question: trace.question,
    result: mutableTrace,
    retriever: mutatingRetriever,
  });
  assert.equal(result.ok, true, result.message);
  assert.equal(result.traceRoot, trace.receipt.traceRoot);
  assert.notEqual(result.traceRoot, forgedRoot);
});

test('verifyCortexAnswer reads input options once and rejects polluted prototype options', async () => {
  const { bytes, trace } = await makeFixture();

  let retrieverReads = 0;
  const inputWithGetter = {
    image: bytes,
    question: trace.question,
    result: trace,
  };
  Object.defineProperty(inputWithGetter, 'retriever', {
    enumerable: true,
    get() {
      retrieverReads += 1;
      return undefined;
    },
  });
  const ok = await verifyCortexAnswer(inputWithGetter);
  assert.equal(ok.ok, true, ok.message);
  assert.equal(retrieverReads, 1);

  Object.defineProperty(Object.prototype, 'retriever', {
    value: () => ({ hits: [] }),
    configurable: true,
  });
  try {
    const polluted = await verifyCortexAnswer({
      image: bytes,
      question: trace.question,
      result: trace,
    });
    assert.equal(polluted.ok, true, polluted.message);
  } finally {
    delete Object.prototype.retriever;
  }
});

test('verifyCortexAnswer normalizes thrown errors and handles revoked proxy inputs safely', async () => {
  const { bytes, trace } = await makeFixture();

  const revokedInput = Proxy.revocable(
    { image: bytes, question: trace.question, result: trace },
    {}
  );
  revokedInput.revoke();
  const revokedRes = await verifyCortexAnswer(revokedInput.proxy);
  assert.equal(revokedRes.ok, false);
  assert.equal(revokedRes.code, 'CORTEX_TRACE_INVALID');

  const throwingTrace = { ...trace };
  Object.defineProperty(throwingTrace, 'rounds', {
    enumerable: true,
    get() {
      const err = new Error('boom');
      Object.defineProperty(err, 'code', {
        get() {
          return 'FORGED_CODE';
        },
      });
      throw err;
    },
  });
  const errRes = await verifyCortexAnswer({
    image: bytes,
    question: trace.question,
    result: throwingTrace,
  });
  assert.equal(errRes.ok, false);
  assert.equal(errRes.code, 'CORTEX_TRACE_INVALID');
});
