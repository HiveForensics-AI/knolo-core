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
