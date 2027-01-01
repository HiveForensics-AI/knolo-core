import test from 'node:test';
import assert from 'node:assert/strict';
import { compareReflexVariantsV1 } from '../dist/index.js';

test('compareReflexVariantsV1 snapshots tasks and variants against async mutation during model.run', async () => {
  const tasks = [
    { id: 't1', family: 'f1', query: 'alpha query' },
    { id: 't2', family: 'f1', query: 'beta query' },
  ];
  const variants = [
    {
      id: 'v1',
      model: {
        modelId: 'mock-1',
        async run({ taskId }) {
          if (taskId === 't1') {
            // Mutate caller arrays while awaiting async model execution.
            tasks.pop();
            variants.pop();
          }
          return { failure: false, outputTokens: 5, latencyMs: 1 };
        },
      },
    },
  ];

  const report = await compareReflexVariantsV1(tasks, variants);
  assert.equal(report.taskCount, 2);
  assert.equal(report.variants.length, 1);
  assert.equal(report.variants[0].totalTasks, 2);
  assert.equal(report.variants[0].answeredTasks, 2);
  assert.equal(report.variants[0].abstainedTasks, 0);
  assert.equal(report.variants[0].coverage, 1);
});

test('compareReflexVariantsV1 reads task, variant, and result.failure properties once (TOCTOU getter defense)', async () => {
  let taskIdReads = 0;
  let queryReads = 0;
  let variantIdReads = 0;
  let modelIdReads = 0;
  let failureReads = 0;

  const tasks = [
    {
      get id() {
        taskIdReads += 1;
        return taskIdReads === 1 ? 't1' : 'tampered-task';
      },
      family: 'f1',
      get query() {
        queryReads += 1;
        return queryReads === 1 ? 'real query' : '';
      },
    },
  ];

  const variants = [
    {
      get id() {
        variantIdReads += 1;
        return variantIdReads === 1 ? 'v1' : 'tampered-variant';
      },
      model: {
        get modelId() {
          modelIdReads += 1;
          return modelIdReads === 1 ? 'mock-1' : 'tampered-model';
        },
        async run({ taskId, query }) {
          assert.equal(taskId, 't1');
          assert.equal(query, 'real query');
          return {
            get failure() {
              failureReads += 1;
              return failureReads === 1 ? false : true;
            },
            outputTokens: 3,
            latencyMs: 2,
          };
        },
      },
    },
  ];

  const report = await compareReflexVariantsV1(tasks, variants);
  assert.equal(taskIdReads, 1);
  assert.equal(queryReads, 1);
  assert.equal(variantIdReads, 1);
  assert.equal(modelIdReads, 1);
  assert.equal(failureReads, 1);
  assert.equal(report.variants[0].id, 'v1');
  assert.equal(report.variants[0].modelId, 'mock-1');
  assert.equal(report.variants[0].failures, 0);
});

test('compareReflexVariantsV1 preserves class-instance model adapters with prototype run method', async () => {
  class ClassModel {
    constructor() {
      this.modelId = 'class-model';
    }
    async run() {
      return { failure: false, outputTokens: 1, latencyMs: 1 };
    }
  }
  const report = await compareReflexVariantsV1(
    [{ id: 't1', family: 'f1', query: 'hello world' }],
    [{ id: 'v1', model: new ClassModel() }]
  );
  assert.equal(report.variants[0].modelId, 'class-model');
  assert.equal(report.variants[0].totalInputTokens, 2);
});
