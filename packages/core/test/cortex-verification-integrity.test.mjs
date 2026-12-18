import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { digest } from '../dist/experimental/kar/canonicalize.js';
import { buildPack, createKnowledgeImageV5 } from '../dist/index.js';
import {
  askCortex,
  cortexAnswerRoot,
  cortexEvidenceRoot,
  cortexQuestionDigest,
  cortexTraceRoot,
  createCortexDossier,
  createCortexSession,
  explainCortexAnswer,
  validateCortexTrace,
  verifyCortexAnswer,
  verifyCortexDossier,
} from '../dist/cortex/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const encoder = new TextEncoder();

async function packBytes() {
  return buildPack([
    { id: 'alpha', text: 'Alpha inspection of the valve passed on Monday.' },
    { id: 'beta', text: 'Beta inspection of the valve failed on Tuesday.' },
  ]);
}

function resealTrace(trace) {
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

test('validateCortexTrace and verifyCortexAnswer reject extra unhashed fields across trace objects', async () => {
  const bytes = await packBytes();
  const session = await createCortexSession({ image: bytes });
  const trace = await askCortex(session, {
    question: 'valve inspection',
    mode: 'find_relevant',
  });

  const mutations = [
    ['top-level', (t) => ({ ...t, verified: true, approvedBy: 'admin' })],
    ['image', (t) => ({ ...t, image: { ...t.image, signed: true } })],
    ['policy', (t) => ({ ...t, policy: { ...t.policy, override: true } })],
    ['answer', (t) => ({ ...t, answer: { ...t.answer, claimProven: true } })],
    [
      'receipt',
      (t) => ({ ...t, receipt: { ...t.receipt, signature: 'forged' } }),
    ],
    [
      'selectedEvidence',
      (t) => ({
        ...t,
        selectedEvidence: t.selectedEvidence.map((item, idx) =>
          idx === 0 ? { ...item, trusted: true } : item
        ),
      }),
    ],
  ];

  for (const [label, mutate] of mutations) {
    const forged = mutate(structuredClone(trace));
    assert.throws(
      () => validateCortexTrace(forged),
      `expected validateCortexTrace to reject injected ${label} property`
    );
    const verdict = await verifyCortexAnswer({
      image: bytes,
      question: trace.question,
      result: forged,
    });
    assert.equal(
      verdict.ok,
      false,
      `expected verifyCortexAnswer to reject injected ${label} property`
    );
    assert.equal(verdict.code, 'CORTEX_TRACE_INVALID');
  }
});

test('verifyCortexAnswer closes omitted selectedEvidence, empty source spoofing, key-order receipt mismatch, and queryEmbedding policy bypass', async () => {
  const bytes = await packBytes();
  const session = await createCortexSession({ image: bytes });
  const trace = await askCortex(session, {
    question: 'valve inspection',
    mode: 'find_relevant',
  });
  assert.equal(trace.selectedEvidence.length, 2);

  // Dropping one selected hit from selectedEvidence (while keeping it in rounds[0].selectedIds) and resealing must fail.
  const dropped = structuredClone(trace);
  dropped.selectedEvidence = [dropped.selectedEvidence[0]];
  const droppedVerdict = await verifyCortexAnswer({
    image: bytes,
    question: trace.question,
    result: resealTrace(dropped),
  });
  assert.equal(droppedVerdict.ok, false);
  assert.equal(droppedVerdict.code, 'CORTEX_EVIDENCE_UNBOUND');

  // V5 object with no source metadata must reject forged source: "".
  const v5NoSource = createKnowledgeImageV5({
    actor: 'cortex-integrity',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('The valve passed inspection.'),
        meta: {},
      },
    ],
  });
  const v5Session = await createCortexSession({ image: v5NoSource.bytes });
  const v5Trace = await askCortex(v5Session, {
    question: 'valve',
    mode: 'find_relevant',
  });
  assert.equal(v5Trace.selectedEvidence[0].source, undefined);

  const emptySource = structuredClone(v5Trace);
  emptySource.selectedEvidence[0].source = '';
  const emptySourceVerdict = await verifyCortexAnswer({
    image: v5NoSource.bytes,
    question: v5Trace.question,
    result: resealTrace(emptySource),
  });
  assert.equal(emptySourceVerdict.ok, false);

  // Reordered JSON keys inside round.queryReceipt must still verify (not false-fail on JSON.stringify key order).
  const reordered = structuredClone(v5Trace);
  const origReceipt = reordered.rounds[0].queryReceipt;
  reordered.rounds[0].queryReceipt = {
    normalizedQuery: origReceipt.normalizedQuery,
    stateRoot: origReceipt.stateRoot,
    resultRoot: origReceipt.resultRoot,
    planRoot: origReceipt.planRoot,
    kind: origReceipt.kind,
  };
  const reorderedVerdict = await verifyCortexAnswer({
    image: v5NoSource.bytes,
    question: v5Trace.question,
    result: reordered,
  });
  assert.equal(reorderedVerdict.ok, true, reorderedVerdict.message);

  // Passing queryEmbedding when policy.allowSemanticRerank is false must fail closed.
  const embedVerdict = await verifyCortexAnswer({
    image: bytes,
    question: trace.question,
    result: trace,
    queryEmbedding: new Float32Array([1, 0, 0]),
  });
  assert.equal(embedVerdict.ok, false);
  assert.equal(embedVerdict.code, 'CORTEX_POLICY_INVALID');
});

test('verifyCortexAnswer rejects KAR proposition substitution on prove_or_abstain traces', async () => {
  const dir = path.resolve(here, '../../../examples/kar-v6/contracts');
  const image = readFileSync(path.join(dir, 'knowledge.knolo'));
  const graph = JSON.parse(
    readFileSync(path.join(dir, 'knowledge.kar.json'), 'utf8')
  );
  const plan = JSON.parse(readFileSync(path.join(dir, 'plan.json'), 'utf8'));
  const session = await createCortexSession({ image, graph, plan });
  const trace = await askCortex(session, {
    question: 'What evidence bears on customer cancellation?',
    mode: 'prove_or_abstain',
  });

  // Substitute an unrelated KAR proposition while resealing the trace for a different question.
  const otherTrace = await askCortex(session, {
    question: 'Unrelated sensitive question about cancellation',
    mode: 'prove_or_abstain',
  });
  const substituted = structuredClone(otherTrace);
  substituted.karEvaluations = structuredClone(trace.karEvaluations);
  const verdict = await verifyCortexAnswer({
    image,
    graph,
    question: substituted.question,
    result: resealTrace(substituted),
  });
  assert.equal(verdict.ok, false);
  assert.equal(verdict.code, 'CORTEX_KAR_UNBOUND');
});

test('validateCortexTrace rejects NaN/Infinity scores, duplicate/overlapping round selections, zero-evidence ANSWERED, malformed digests, and non-normalized questions', async () => {
  const bytes = await packBytes();
  const session = await createCortexSession({ image: bytes });
  const trace = await askCortex(session, {
    question: 'valve inspection',
    mode: 'find_relevant',
  });

  // Non-finite score (NaN / Infinity) must fail validateCortexTrace.
  for (const badScore of [
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ]) {
    const forged = structuredClone(trace);
    forged.selectedEvidence[0].score = badScore;
    assert.throws(() => validateCortexTrace(resealTrace(forged)));
  }

  // Duplicate selectedIds in a round must fail validateCortexTrace.
  const dupSelected = structuredClone(trace);
  dupSelected.rounds[0].selectedIds = [
    dupSelected.rounds[0].selectedIds[0],
    dupSelected.rounds[0].selectedIds[0],
  ];
  assert.throws(() => validateCortexTrace(resealTrace(dupSelected)));

  // Overlapping selectedIds and rejected in the same round must fail validateCortexTrace.
  const overlap = structuredClone(trace);
  overlap.rounds[0].rejected = [
    { id: overlap.rounds[0].selectedIds[0], reason: 'contradictory' },
  ];
  assert.throws(() => validateCortexTrace(resealTrace(overlap)));

  // Zero-evidence trace claiming status: ANSWERED must fail validateCortexTrace.
  const zeroAnswered = structuredClone(trace);
  zeroAnswered.rounds[0].selectedIds = [];
  zeroAnswered.selectedEvidence = [];
  zeroAnswered.answer = {
    status: 'ANSWERED',
    text: '',
    claims: [],
    citations: [],
    gaps: [],
  };
  assert.throws(() => validateCortexTrace(resealTrace(zeroAnswered)));

  // Malformed digest string (not sha256 + 64 lowercase hex) must fail validateCortexTrace.
  const badDigest = structuredClone(trace);
  badDigest.image.stateRoot = 'sha256-not-valid-hex';
  assert.throws(() => validateCortexTrace(resealTrace(badDigest)));

  // Whitespace-only / unnormalized question must fail validateCortexTrace.
  const unnormalized = structuredClone(trace);
  unnormalized.question = '   ';
  unnormalized.questionDigest = cortexQuestionDigest(unnormalized.question);
  assert.throws(() => validateCortexTrace(resealTrace(unnormalized)));
});

test('verifyCortexDossier rejects non-plain/non-JSON/getter-TOCTOU dossiers and explainCortexAnswer handles prototype-named evidence IDs', async () => {
  const bytes = await packBytes();
  const session = await createCortexSession({ image: bytes });
  const trace = await askCortex(session, {
    question: 'valve inspection',
    mode: 'find_relevant',
  });
  const dossier = createCortexDossier(trace);

  assert.equal(verifyCortexDossier(dossier, trace).ok, true);

  // Getter TOCTOU on dossierRoot must not allow inconsistent reads.
  let reads = 0;
  const toctouDossier = { ...structuredClone(dossier) };
  Object.defineProperty(toctouDossier, 'dossierRoot', {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? dossier.dossierRoot : `sha256-${'00'.repeat(32)}`;
    },
  });
  const toctouVerdict = verifyCortexDossier(toctouDossier, trace);
  assert.equal(toctouVerdict.ok, false);

  // Non-JSON values (NaN / BigInt / exotic objects) must fail closed in verifyCortexDossier.
  const nanDossier = structuredClone(dossier);
  nanDossier.selectedEvidence[0].score = Number.NaN;
  const { dossierRoot: _ignored, ...nanBody } = nanDossier;
  nanDossier.dossierRoot = digest(nanBody);
  assert.equal(verifyCortexDossier(nanDossier, trace).ok, false);

  // Prototype property names as evidenceId must not crash explainCortexAnswer.
  const protoTrace = structuredClone(trace);
  protoTrace.rounds[0].lexicalHitIds = ['toString'];
  protoTrace.rounds[0].selectedIds = ['toString'];
  protoTrace.rounds[0].rejected = [];
  protoTrace.selectedEvidence = [
    {
      ...protoTrace.selectedEvidence[0],
      id: 'toString',
    },
  ];
  protoTrace.answer = {
    status: 'ANSWERED',
    text: 'Valve passed.',
    claims: [{ text: 'Valve passed.', evidenceIds: ['toString'] }],
    citations: [
      {
        evidenceId: 'toString',
        excerpt: protoTrace.selectedEvidence[0].excerpt,
      },
    ],
    gaps: [],
  };
  const sealedProto = resealTrace(protoTrace);
  const explained = explainCortexAnswer(sealedProto);
  assert.equal(explained.citationMap.toString.length, 1);
  assert.equal(explained.citationMap.toString[0].evidenceId, 'toString');

  // A hostile model cannot both select and reject the same retrieved hit.
  const hostileSession = await createCortexSession({
    image: bytes,
    model: {
      selectEvidence({ hits }) {
        return {
          selectedIds: [hits[0].id],
          rejected: [{ id: hits[0].id, reason: 'contradictory' }],
          reason: 'contradictory',
        };
      },
      synthesizeAnswer({ evidence }) {
        return {
          text: 'Valve passed.',
          citations: [{ evidenceId: evidence[0].id }],
        };
      },
    },
  });
  await assert.rejects(
    () =>
      askCortex(hostileSession, {
        question: 'valve inspection',
        mode: 'evidence_answer',
      }),
    (error) => error?.code === 'CORTEX_MODEL_UNBOUND'
  );
});
