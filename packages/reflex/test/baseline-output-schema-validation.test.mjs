import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildReflexImageV1,
  compareReflexVariantsV1,
  evaluateReflexPolicyV1,
  openReflexSessionV1,
  REFLEX_SCHEMA_VERSIONS,
} from '../dist/index.js';

async function createStrictSchemaSession() {
  const built = buildReflexImageV1({
    namespace: 'support',
    atoms: [
      {
        schema: REFLEX_SCHEMA_VERSIONS.atom,
        type: 'procedure',
        key: 'support.classify-intent',
        scope: { namespace: 'support' },
        requires: [],
        conflicts: [],
        sourceIds: [],
        body: { steps: ['Classify account recovery requests as JSON.'] },
      },
    ],
    bundles: [
      {
        schema: REFLEX_SCHEMA_VERSIONS.bundle,
        key: 'support.classify-intent.bundle',
        namespace: 'support',
        requiredAtomKeys: ['support.classify-intent'],
        outputSchema: {
          type: 'object',
          required: ['intent', 'confidence'],
          additionalProperties: false,
          properties: {
            intent: {
              type: 'string',
              enum: ['account_recovery', 'billing'],
            },
            confidence: { type: 'integer' },
          },
        },
        renderer: 'reflex-renderer-v1',
      },
    ],
  });
  return openReflexSessionV1(built.image.bytes, { namespace: 'support' });
}

test('compareReflexVariantsV1 counts bundle outputSchema violations as failures and matches evaluateReflexPolicyV1', async () => {
  const session = await createStrictSchemaSession();
  const tasks = [
    { id: 't1', family: 'support', query: 'account recovery request' },
    { id: 't2', family: 'support', query: 'account recovery request' },
    { id: 't3', family: 'support', query: 'account recovery request' },
    { id: 't4', family: 'support', query: 'unmatched weather question' },
  ];

  const outputsByTask = new Map([
    // Valid structured output matching outputSchema -> pass
    [
      't1',
      {
        failure: false,
        output: { intent: 'account_recovery', confidence: 95 },
      },
    ],
    // Schema violation despite failure: false -> must count as failure + outputValidationFailure
    [
      't2',
      {
        failure: false,
        output: { intent: 'unknown_label', confidence: 'high' },
      },
    ],
    // Both adapter failure: true and schema violation -> single task failure, 1 outputValidationFailure
    ['t3', { failure: true, output: { unexpected: true } }],
  ]);

  const model = {
    modelId: 'student-v1',
    revision: 'rev-1',
    async run({ taskId }) {
      return outputsByTask.get(taskId) ?? { failure: false };
    },
  };

  const policyReport = await evaluateReflexPolicyV1(session, tasks, model, {
    alpha: 0.05,
    riskCeiling: 0.9,
    minCoverage: 0.5,
  });
  const comparison = await compareReflexVariantsV1(
    tasks,
    [
      { id: 'no-pack', model },
      { id: 'reflex-session', session, model },
    ],
    { alpha: 0.05, riskCeiling: 0.9 }
  );

  const baselineVariant = comparison.variants[0];
  const sessionVariant = comparison.variants[1];

  // No-pack baseline has no selected Reflex bundle outputSchema: only explicit failure: true counts.
  assert.equal(baselineVariant.answeredTasks, 4);
  assert.equal(baselineVariant.outputValidationFailures, 0);
  assert.equal(baselineVariant.failures, 1);

  // Session-backed variant must agree identically with evaluateReflexPolicyV1 on failure & bound metrics.
  assert.equal(sessionVariant.answeredTasks, 3);
  assert.equal(sessionVariant.abstainedTasks, 1);
  assert.equal(
    sessionVariant.outputValidationFailures,
    policyReport.outputValidationFailures
  );
  assert.equal(sessionVariant.outputValidationFailures, 2);
  assert.equal(sessionVariant.failures, policyReport.failures);
  assert.equal(sessionVariant.failures, 2);
  assert.equal(sessionVariant.failureRate, policyReport.failureRate);
  assert.equal(
    sessionVariant.upperFailureBound,
    policyReport.upperFailureBound
  );
});

test('compareReflexVariantsV1 ignores inherited result.output and reads own result.output at most once', async () => {
  const session = await createStrictSchemaSession();
  const tasks = [
    { id: 't1', family: 'support', query: 'account recovery request' },
    { id: 't2', family: 'support', query: 'account recovery request' },
  ];

  let outputReads = 0;
  const model = {
    modelId: 'student-v1',
    revision: 'rev-1',
    async run({ taskId }) {
      if (taskId === 't1') {
        // Inherited output on prototype must be ignored (treated as absent).
        return Object.assign(
          Object.create({ output: { invalidPrototypePayload: true } }),
          { failure: false }
        );
      }
      return {
        failure: false,
        get output() {
          outputReads += 1;
          return outputReads === 1
            ? { intent: 'account_recovery', confidence: 90 }
            : { tamperedOnSecondRead: true };
        },
      };
    },
  };

  const report = await compareReflexVariantsV1(tasks, [
    { id: 'reflex-session', session, model },
  ]);
  assert.equal(outputReads, 1);
  assert.equal(report.variants[0].outputValidationFailures, 0);
  assert.equal(report.variants[0].failures, 0);
});
