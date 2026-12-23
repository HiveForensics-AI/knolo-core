import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyReflexBenchmarkDatasetV1,
  validateReflexBenchmarkDatasetEnvelopeV1,
} from '../dist/benchmark.js';

function validEnvelope(overrides = {}) {
  return {
    schema: 'knolo.reflex.benchmark-dataset/v1',
    kind: 'production',
    taskType: 'intent-classification',
    source: { id: 'src-1', revision: 'r1', owner: 'team' },
    tasks: [
      {
        id: 't1',
        family: 'billing',
        query: 'refund',
        expectedIntent: 'refund',
      },
    ],
    ...overrides,
  };
}

test('classifyReflexBenchmarkDatasetV1 rejects -0 and unsafe integers while keeping 0 valid', () => {
  assert.equal(
    classifyReflexBenchmarkDatasetV1(0, 'public-seed'),
    'public-seed-only'
  );
  assert.equal(
    classifyReflexBenchmarkDatasetV1(500, 'production', 500),
    'production-candidate'
  );
  assert.throws(
    () => classifyReflexBenchmarkDatasetV1(-0, 'public-seed'),
    /non-negative integer/
  );
  assert.throws(
    () =>
      classifyReflexBenchmarkDatasetV1(
        Number.MAX_SAFE_INTEGER + 1,
        'production'
      ),
    /non-negative integer/
  );
  assert.throws(
    () =>
      classifyReflexBenchmarkDatasetV1(
        10,
        'production',
        Number.MAX_SAFE_INTEGER + 1
      ),
    /positive integer/
  );
});

test('validateReflexBenchmarkDatasetEnvelopeV1 rejects inherited properties and sparse tasks', () => {
  assert.doesNotThrow(() =>
    validateReflexBenchmarkDatasetEnvelopeV1(validEnvelope())
  );

  assert.throws(
    () =>
      validateReflexBenchmarkDatasetEnvelopeV1(Object.create(validEnvelope())),
    /envelope schema/
  );

  assert.throws(
    () =>
      validateReflexBenchmarkDatasetEnvelopeV1(
        validEnvelope({
          source: Object.create({ id: 'src-1', revision: 'r1', owner: 'team' }),
        })
      ),
    /requires a non-empty id/
  );

  const sparseTasks = [];
  sparseTasks.length = 1;
  assert.throws(
    () =>
      validateReflexBenchmarkDatasetEnvelopeV1(
        validEnvelope({ tasks: sparseTasks })
      ),
    /must not be sparse/
  );
});
