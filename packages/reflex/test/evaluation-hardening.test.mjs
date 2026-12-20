import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildReflexImageV1,
  clopperPearsonUpper,
  openReflexSessionV1,
  evaluateReflexPolicyV1,
  REFLEX_SCHEMA_VERSIONS,
} from '../dist/index.js';

function makeSession() {
  const built = buildReflexImageV1({
    namespace: 'support',
    atoms: [
      {
        schema: REFLEX_SCHEMA_VERSIONS.atom,
        key: 'support.recovery',
        type: 'procedure',
        scope: { namespace: 'support' },
        body: { steps: ['Identify the provider.'] },
        requires: [],
        conflicts: [],
        sourceIds: [],
      },
    ],
    bundles: [
      {
        schema: REFLEX_SCHEMA_VERSIONS.bundle,
        key: 'support.recovery.default',
        namespace: 'support',
        requiredAtomKeys: ['support.recovery'],
        outputSchema: { type: 'object' },
        renderer: 'reflex-renderer-v1',
      },
    ],
  });
  return openReflexSessionV1(built.image.bytes, {
    namespace: 'support',
    maxInputTokens: 2048,
  });
}

test('clopperPearsonUpper validates safe integer non-negative-zero counts and avoids catastrophic cancellation', () => {
  for (const [f, n, a] of [
    [-0, 10, 0.05],
    [0, -0, 0.05],
    [0, Number.MAX_SAFE_INTEGER + 1, 0.05],
    [Number.MAX_SAFE_INTEGER + 1, Number.MAX_SAFE_INTEGER + 1, 0.05],
    [0, 10, '0.05'],
  ]) {
    assert.throws(() => clopperPearsonUpper(f, n, a));
  }

  // At trials = 5e15 and alpha = 0.05, true bound is -expm1(ln(0.05)/5e15) ≈ 5.99146e-16.
  const bound = clopperPearsonUpper(0, 5_000_000_000_000_000, 0.05);
  const expected = -Math.log(0.05) / 5_000_000_000_000_000;
  assert.ok(Math.abs(bound - expected) / expected < 1e-9);
});

test('evaluateReflexPolicyV1 ignores inherited datasetSplitDigest and validates policyId, session, model, and model outputs', async () => {
  const session = await makeSession();
  const tasks = [{ id: 't1', family: 'recovery', query: 'recovery provider' }];
  const okModel = {
    modelId: 'm1',
    revision: 'r1',
    async run() {
      return { failure: false, outputTokens: 12, latencyMs: 1.5 };
    },
  };

  // Inherited datasetSplitDigest must not bypass own-property check or certify the profile.
  const protoConfig = Object.create({
    datasetSplitDigest: `sha256-${'a'.repeat(64)}`,
  });
  protoConfig.riskCeiling = 0.99;
  const report = await evaluateReflexPolicyV1(
    session,
    tasks,
    okModel,
    protoConfig
  );
  assert.equal(report.profile.datasetSplitDigest, null);
  assert.equal(report.status, 'uncertified');

  // Blank or non-string policyId is rejected.
  await assert.rejects(
    () => evaluateReflexPolicyV1(session, tasks, okModel, { policyId: '   ' }),
    /policyId/
  );

  // Invalid session and model are rejected after config/task validation.
  await assert.rejects(
    () => evaluateReflexPolicyV1({}, tasks, okModel),
    /session is invalid/
  );
  await assert.rejects(
    () =>
      evaluateReflexPolicyV1(session, tasks, {
        modelId: '   ',
        revision: 'r1',
        run: async () => ({ failure: false }),
      }),
    /model must provide/
  );

  // Malformed model.run() results fail closed.
  for (const badResult of [
    null,
    { failure: 'no' },
    { failure: false, policyViolation: 'yes' },
    { failure: false, outputTokens: -1 },
    { failure: false, outputTokens: -0 },
    { failure: false, outputTokens: 1.5 },
    { failure: false, latencyMs: Number.NaN },
    { failure: false, latencyMs: -0 },
    { failure: false, latencyMs: Number.POSITIVE_INFINITY },
    { failure: false, latencyMs: 1e12 },
  ]) {
    await assert.rejects(() =>
      evaluateReflexPolicyV1(session, tasks, {
        modelId: 'm1',
        revision: 'r1',
        async run() {
          return badResult;
        },
      })
    );
  }
});
