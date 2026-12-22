import assert from 'node:assert/strict';
import test from 'node:test';

import { CortexError, validateCortexTrace } from '../dist/cortex/index.js';

test('validateCortexTrace rejects prototype-inherited trace fields and array policy', () => {
  const protoTrace = {
    format: 'knolo-cortex-trace-v1',
    question: 'What is Knolo?',
    questionDigest: 'sha256-0000',
  };
  const inheritedTrace = Object.create(protoTrace);

  assert.throws(
    () => validateCortexTrace(inheritedTrace),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );

  const arrayPolicyTrace = {
    format: 'knolo-cortex-trace-v1',
    question: 'What is Knolo?',
    questionDigest: 'sha256-0000',
    image: { kind: 'v5-image', stateRoot: `sha256-${'a'.repeat(64)}` },
    policy: Object.assign([], {
      maxRounds: 1,
      maxCandidatesPerRound: 1,
      maxEvidenceInAnswer: 1,
      requireCitations: true,
      allowSemanticRerank: false,
      allowAbstain: true,
    }),
  };

  assert.throws(
    () => validateCortexTrace(arrayPolicyTrace),
    (err) => err instanceof CortexError && err.code === 'CORTEX_TRACE_INVALID'
  );
});
