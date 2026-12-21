import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack } from '../dist/index.js';
import {
  askCortex,
  createCortexSession,
} from '../dist/cortex/index.js';
import { cortexTraceRoot, sealCortexTrace } from '../dist/cortex/roots.js';
import { validateCortexTrace } from '../dist/cortex/validate.js';

test('cortexTraceRoot and sealCortexTrace omit explicit undefined optional image identity fields consistently with JSON round-trip', async () => {
  const pack = await buildPack([
    { id: 'doc-1', text: 'Valve inspection passed on Monday.' },
  ]);
  const session = await createCortexSession({ image: pack });
  const trace = await askCortex(session, {
    question: 'valve inspection',
    mode: 'find_relevant',
  });

  const baseInput = {
    questionDigest: trace.questionDigest,
    policy: trace.policy,
    rounds: trace.rounds,
    selectedIds: trace.selectedEvidence.map((item) => item.id),
    answerRoot: trace.receipt.answerRoot,
    evidenceRoot: trace.receipt.evidenceRoot,
  };

  const omitted = cortexTraceRoot({
    ...baseInput,
    image: { kind: trace.image.kind, stateRoot: trace.image.stateRoot },
  });
  const explicitUndefined = cortexTraceRoot({
    ...baseInput,
    image: {
      kind: trace.image.kind,
      stateRoot: trace.image.stateRoot,
      commitDigest: undefined,
      knowledgeRoot: undefined,
    },
  });
  assert.equal(explicitUndefined, omitted);

  // Sealing a trace with explicit undefined optional image fields must survive JSON round-trip validation.
  const sealed = sealCortexTrace({
    format: trace.format,
    question: trace.question,
    questionDigest: trace.questionDigest,
    image: {
      kind: trace.image.kind,
      stateRoot: trace.image.stateRoot,
      commitDigest: undefined,
      knowledgeRoot: undefined,
    },
    policy: trace.policy,
    rounds: trace.rounds,
    selectedEvidence: trace.selectedEvidence,
    answer: trace.answer,
  });
  const roundTripped = JSON.parse(JSON.stringify(sealed));
  const validated = validateCortexTrace(roundTripped);
  assert.equal(validated.receipt.traceRoot, omitted);
});
