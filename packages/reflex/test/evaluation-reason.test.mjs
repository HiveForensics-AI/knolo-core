import assert from 'node:assert/strict';
import test from 'node:test';
import { clopperPearsonUpper, evaluateReflexPolicyV1 } from '../dist/index.js';

const dummySession = {
  config: { tokenizerId: 'tok-1', maxInputTokens: 256 },
  manifest: { behaviorRoot: `sha256-${'a'.repeat(64)}` },
};
const dummyModel = {
  modelId: 'm1',
  revision: 'r1',
  run: async () => ({ failure: false }),
};

test('evaluateReflexPolicyV1 names which task, session, or model field failed', async () => {
  await assert.rejects(
    () => evaluateReflexPolicyV1(dummySession, 'not-array', dummyModel),
    /Evaluation tasks require IDs and families\. tasks must be an array\./
  );
  const sparse = new Array(1);
  await assert.rejects(
    () => evaluateReflexPolicyV1(dummySession, sparse, dummyModel),
    /Evaluation tasks require IDs and families\. tasks\[0\] must not be a sparse hole\./
  );
  await assert.rejects(
    () =>
      evaluateReflexPolicyV1(
        dummySession,
        [{ id: '', family: 'a', query: 'q' }],
        dummyModel
      ),
    /Evaluation tasks require IDs and families\. tasks\[0\]\.id must be a non-empty string\./
  );
  await assert.rejects(
    () =>
      evaluateReflexPolicyV1(
        dummySession,
        [{ id: 't1', family: ' ', query: 'q' }],
        dummyModel
      ),
    /Evaluation tasks require IDs and families\. tasks\[0\]\.family must be a non-empty string\./
  );
  await assert.rejects(
    () =>
      evaluateReflexPolicyV1(
        dummySession,
        [{ id: 't1', family: 'a', query: 123 }],
        dummyModel
      ),
    /Evaluation tasks require IDs and families\. tasks\[0\]\.query must be a string\./
  );

  // Session diagnostics
  await assert.rejects(
    () => evaluateReflexPolicyV1(null, [], dummyModel),
    /Evaluation session is invalid\. session must be an object\./
  );
  await assert.rejects(
    () =>
      evaluateReflexPolicyV1({ ...dummySession, config: null }, [], dummyModel),
    /Evaluation session is invalid\. session\.config must be an object\./
  );
  await assert.rejects(
    () =>
      evaluateReflexPolicyV1(
        {
          ...dummySession,
          config: { tokenizerId: '', maxInputTokens: 256 },
        },
        [],
        dummyModel
      ),
    /Evaluation session is invalid\. session\.config\.tokenizerId must be a non-empty string\./
  );
  await assert.rejects(
    () =>
      evaluateReflexPolicyV1(
        {
          ...dummySession,
          config: { tokenizerId: 'tok-1', maxInputTokens: -1 },
        },
        [],
        dummyModel
      ),
    /Evaluation session is invalid\. session\.config\.maxInputTokens must be a non-negative safe integer \(not -0\)\./
  );
  await assert.rejects(
    () =>
      evaluateReflexPolicyV1(
        { ...dummySession, manifest: { behaviorRoot: '' } },
        [],
        dummyModel
      ),
    /Evaluation session is invalid\. session\.manifest\.behaviorRoot must be a non-empty string\./
  );

  // Model diagnostics
  await assert.rejects(
    () => evaluateReflexPolicyV1(dummySession, [], null),
    /Evaluation model must provide modelId, revision, and run\. model must be an object\./
  );
  await assert.rejects(
    () =>
      evaluateReflexPolicyV1(dummySession, [], { ...dummyModel, modelId: '' }),
    /Evaluation model must provide modelId, revision, and run\. model\.modelId must be a non-empty string\./
  );
  await assert.rejects(
    () =>
      evaluateReflexPolicyV1(dummySession, [], { ...dummyModel, revision: '' }),
    /Evaluation model must provide modelId, revision, and run\. model\.revision must be a non-empty string\./
  );
  await assert.rejects(
    () =>
      evaluateReflexPolicyV1(dummySession, [], { ...dummyModel, run: 'nope' }),
    /Evaluation model must provide modelId, revision, and run\. model\.run must be a function\./
  );
});

test('clopperPearsonUpper names which binomial count argument failed', () => {
  assert.throws(
    () => clopperPearsonUpper(-1, 10, 0.05),
    /Invalid binomial counts\. failures must be a non-negative safe integer \(not -0\)\./
  );
  assert.throws(
    () => clopperPearsonUpper(1, -0, 0.05),
    /Invalid binomial counts\. trials must be a non-negative safe integer \(not -0\)\./
  );
  assert.throws(
    () => clopperPearsonUpper(12, 10, 0.05),
    /Invalid binomial counts\. failures \(12\) exceeds trials \(10\)\./
  );
});
