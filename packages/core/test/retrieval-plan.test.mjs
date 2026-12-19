import assert from 'node:assert/strict';
import test from 'node:test';
import { createRetrievalPlan } from '../dist/index.js';

function samplePlanInput() {
  return {
    version: 'retrieval-v4.0',
    normalize: 'unicode-nfkd-diacritic-fold-v1',
    scope: { namespace: [], source: [], requiredPhrases: [] },
    generate: ['lexical-postings'],
    constrain: ['namespace', 'source', 'required-phrases'],
    expand: { enabled: true, graph: false },
    rescore: ['bm25l', 'proximity', 'heading'],
    semantic: { enabled: false, grounded: true },
    diversify: 'stable-id-mmr-v1',
    options: { topK: 10, minScore: 0 },
  };
}

test('createRetrievalPlan rejects non-plain inputs instead of hashing undefined or null', () => {
  for (const invalid of [
    undefined,
    null,
    'plan',
    123,
    [],
    Object.create(samplePlanInput()),
    { toJSON: () => undefined },
  ]) {
    assert.throws(() => createRetrievalPlan(invalid), TypeError);
  }
});

test('createRetrievalPlan excludes pre-existing planHash so re-hashing a plan is idempotent', () => {
  const first = createRetrievalPlan(samplePlanInput());
  const second = createRetrievalPlan(first);
  assert.equal(second.planHash, first.planHash);
  assert.deepEqual(second, first);

  const tampered = createRetrievalPlan({
    ...first,
    planHash: 'sha256-' + '0'.repeat(64),
  });
  assert.equal(tampered.planHash, first.planHash);
});
