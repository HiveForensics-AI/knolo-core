import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack } from '../dist/index.js';
import {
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
