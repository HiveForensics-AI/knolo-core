import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateReflexPolicyV1 } from '../dist/evaluation.js';

test('evaluateReflexPolicyV1 rejects bad config, -0 floors, sparse/malformed tasks, and non-object minFamilyCoverage', async () => {
  const dummySession = {};
  const dummyModel = {
    modelId: 'm1',
    revision: 'r1',
    async run() {
      return { failure: false };
    },
  };

  await assert.rejects(
    () => evaluateReflexPolicyV1(dummySession, [], dummyModel, null),
    /config must be an object/
  );
  await assert.rejects(
    () => evaluateReflexPolicyV1(dummySession, [], dummyModel, []),
    /config must be an object/
  );
  await assert.rejects(
    () =>
      evaluateReflexPolicyV1(dummySession, [], dummyModel, {
        minCoverage: -0,
      }),
    /minimum coverage must be between 0 and 1/
  );
  await assert.rejects(
    () =>
      evaluateReflexPolicyV1(dummySession, [], dummyModel, {
        minFamilyCoverage: ['bad'],
      }),
    /minFamilyCoverage must be an object/
  );
  await assert.rejects(
    () =>
      evaluateReflexPolicyV1(dummySession, [], dummyModel, {
        minFamilyCoverage: { billing: -0 },
      }),
    /minimum coverage for billing/
  );

  const sparseTasks = [];
  sparseTasks.length = 1;
  await assert.rejects(
    () => evaluateReflexPolicyV1(dummySession, sparseTasks, dummyModel),
    /tasks require IDs and families/
  );

  await assert.rejects(
    () =>
      evaluateReflexPolicyV1(
        dummySession,
        [{ id: 't1', family: 'billing', query: 123 }],
        dummyModel
      ),
    /tasks require IDs and families/
  );
});

test('evaluateReflexPolicyV1 rejects duplicate task IDs instead of counting one task many times', async () => {
  const dummySession = {};
  let runs = 0;
  const model = {
    modelId: 'm1',
    revision: 'r1',
    async run() {
      runs += 1;
      return { failure: false };
    },
  };
  const task = { id: 't1', family: 'billing', query: 'refund' };
  await assert.rejects(
    () =>
      evaluateReflexPolicyV1(
        dummySession,
        [task, { ...task, query: 'another refund' }],
        model
      ),
    /Duplicate task ID: t1\./
  );
  assert.equal(runs, 0);
});
