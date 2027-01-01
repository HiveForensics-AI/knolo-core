import assert from 'node:assert/strict';
import test from 'node:test';
import { compareReflexVariantsV1 } from '../dist/index.js';

const tasks = [{ id: 't1', family: 'support', query: 'reset account' }];
const ok = async () => ({ failure: false });
const model = (run = ok) => ({ modelId: 'student', revision: 'r1', run });

test('rejects invalid options, alpha, and riskCeiling even on empty tasks', async () => {
  let calls = 0;
  const spy = model(async () => ((calls += 1), { failure: false }));
  const vars = [{ id: 'base', model: spy }];
  const badAlpha = [0, 1, NaN, null].map((alpha) => ({ alpha }));
  const badRisk = [-0.1, 1, NaN, Infinity, null].map((riskCeiling) => ({
    riskCeiling,
  }));
  for (const opts of [null, [], ...badAlpha, ...badRisk]) {
    await assert.rejects(() => compareReflexVariantsV1([], vars, opts));
    await assert.rejects(() => compareReflexVariantsV1(tasks, vars, opts));
  }
  assert.equal(calls, 0);
});

test('rejects malformed tasks, blank IDs, and duplicate variants fail-fast', async () => {
  let calls = 0;
  const spy = model(async () => ((calls += 1), { failure: false }));
  const sparse = new Array(2);
  sparse[0] = tasks[0];
  const one = [{ id: 'a', model: spy }];
  for (const t of [null, sparse, [{ id: '1', family: 'f', query: ' ' }]]) {
    await assert.rejects(() => compareReflexVariantsV1(t, one));
  }
  const badModel = { modelId: ' ', revision: 'r1', run: ok };
  const noRun = { modelId: 'm', revision: 'r1' };
  const dup = { id: 'dup', model: spy };
  const badVars = [
    [],
    [{ id: ' ', model: spy }],
    [{ id: 'a', model: badModel }],
    [{ id: 'a', model: noRun }],
    [dup, dup],
  ];
  for (const v of badVars) {
    await assert.rejects(() => compareReflexVariantsV1(tasks, v));
  }
  assert.equal(calls, 0);
});

test('rejects corrupt metrics and accepts zero metrics or empty tasks', async () => {
  const badOut = [-1, 1.5, NaN, null].map((outputTokens) => ({
    failure: false,
    outputTokens,
  }));
  const badLat = [-1, NaN, Infinity, null].map((latencyMs) => ({
    failure: false,
    latencyMs,
  }));
  for (const res of [null, { failure: 'no' }, ...badOut, ...badLat]) {
    const v = [{ id: 'v', model: model(async () => res) }];
    await assert.rejects(() => compareReflexVariantsV1(tasks, v));
  }
  const zRun = async () => ({ failure: false, outputTokens: 0, latencyMs: 0 });
  const z = await compareReflexVariantsV1(tasks, [
    { id: 'z', model: model(zRun) },
  ]);
  assert.equal(z.variants[0].totalOutputTokens, 0);
  assert.equal(z.variants[0].p95LatencyMs, 0);
  const emptyVars = [{ id: 'e', model: model() }];
  const empty = await compareReflexVariantsV1([], emptyVars);
  assert.equal(empty.taskCount, 0);
  assert.equal(empty.variants[0].upperFailureBound, null);
});
