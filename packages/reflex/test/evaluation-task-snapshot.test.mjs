import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildReflexImageV1,
  evaluateReflexPolicyV1,
  openReflexSessionV1,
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

function modelRecording(queries) {
  return {
    modelId: 'm1',
    revision: 'r1',
    async run(input) {
      queries.push(input.query);
      return { failure: false };
    },
  };
}

test('the model only sees the tasks that were validated', async () => {
  const session = await makeSession();
  const validated = [
    { id: 't1', family: 'recovery', query: 'recovery provider' },
    { id: 't2', family: 'recovery', query: 'recovery steps' },
  ];
  const swapped = [
    { id: 't1', family: 'recovery', query: 'swapped one recovery' },
    { id: 't2', family: 'recovery', query: 'swapped two recovery' },
  ];
  const tasks = [];
  for (let index = 0; index < validated.length; index += 1) {
    let reads = 0;
    Object.defineProperty(tasks, index, {
      enumerable: true,
      get() {
        return reads++ === 0 ? validated[index] : swapped[index];
      },
    });
  }
  tasks.length = validated.length;

  const queries = [];
  await evaluateReflexPolicyV1(session, tasks, modelRecording(queries));
  assert.deepEqual(queries, ['recovery provider', 'recovery steps']);
});

test('a plain task list still evaluates', async () => {
  const session = await makeSession();
  const queries = [];
  const report = await evaluateReflexPolicyV1(
    session,
    [{ id: 't1', family: 'recovery', query: 'recovery provider' }],
    modelRecording(queries)
  );
  assert.deepEqual(queries, ['recovery provider']);
  assert.equal(report.totalTasks, 1);
  assert.equal(report.answeredTasks, 1);
});
