import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { canonicalCbor, digestDomain } from '@knolo/core';
import { assignReflexBenchmarkSplitsV1 } from '../dist/index.js';

const checker = fileURLToPath(
  new URL('../../../scripts/check-reflex-benchmark.mjs', import.meta.url)
);
const variants = ['plain', 'full-reflex', 'mrs-reflex'];

function productionReport(taskCount, minimumProductionTasks) {
  const tasks = Array.from({ length: taskCount }, (_, index) => ({
    id: `task-${index + 1}`,
    family: 'support',
    query: `query ${index + 1}`,
    expectation: { mode: 'answer', requiredTerms: ['ok'] },
  }));
  const splitPlan = assignReflexBenchmarkSplitsV1(tasks);
  const plan = {
    version: 2,
    taskDigest: splitPlan.taskDigest,
    splitDigest: splitPlan.splitDigest,
    modelIds: ['m1'],
    variantIds: variants,
    behaviorRoot: 'root',
    selectionPolicyDigests: {},
    frontierDigest: 'frontier',
  };
  return {
    schema: 'knolo.reflex.benchmark/v2',
    benchmark: {
      taskDigest: splitPlan.taskDigest,
      splitDigest: splitPlan.splitDigest,
      splitPlan,
      datasetClass: 'production-candidate',
      datasetKind: 'production',
      ...(minimumProductionTasks === undefined
        ? {}
        : { minimumProductionTasks }),
    },
    variants,
    models: [{ id: 'm1' }],
    runs: [
      {
        model: { id: 'm1' },
        variants: variants.map((id) => ({
          id,
          all: { totalTasks: taskCount },
        })),
      },
    ],
    modelInferenceRun: true,
    pack: { behaviorRoot: 'root' },
    selectionPolicyDigests: {},
    mrs: { frontierDigest: 'frontier' },
    runPlanDigest: digestDomain('reflex-benchmark-plan', canonicalCbor(plan)),
  };
}

function checkReport(t, report) {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-reflex-check-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const reportPath = path.join(dir, 'report.json');
  writeFileSync(reportPath, JSON.stringify(report));
  return spawnSync(process.execPath, [checker, reportPath], {
    encoding: 'utf8',
  });
}

test('benchmark checker rejects a production report that lowers its own task minimum', (t) => {
  for (const minimum of [1, '1', 0, -5, 499.5]) {
    const result = checkReport(t, productionReport(10, minimum));
    assert.notEqual(result.status, 0, `minimum ${minimum} must be rejected`);
    assert.match(result.stderr, /below the minimum task count/);
  }
  const honest = checkReport(t, productionReport(10, 500));
  assert.notEqual(honest.status, 0);
  assert.match(honest.stderr, /below the minimum task count/);
});

test('benchmark checker accepts a production report at the 500-task floor', (t) => {
  const result = checkReport(t, productionReport(500, 500));
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /reproducibility check passed/);
});
