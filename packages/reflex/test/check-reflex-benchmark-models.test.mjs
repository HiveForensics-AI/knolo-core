import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { canonicalCbor, digestDomain } from '@knolo/core';
import { assignReflexBenchmarkSplitsV1 } from '../dist/index.js';
import { verifyReflexBenchmarkReport } from '../../../scripts/check-reflex-benchmark.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const checkerScript = path.join(repoRoot, 'scripts/check-reflex-benchmark.mjs');

function makeReport({ models, runs, modelInferenceRun = true }) {
  const rawTasks = [];
  for (let i = 1; i <= 12; i += 1) {
    rawTasks.push({
      id: `task-${String(i).padStart(2, '0')}`,
      family: i % 2 === 0 ? 'billing' : 'support',
      query: `Sample benchmark question ${i}`,
      expectation: { mode: 'answer' },
    });
  }
  const splitPlan = assignReflexBenchmarkSplitsV1(rawTasks);
  const variants = ['plain', 'full-reflex', 'mrs-reflex'];
  const behaviorRoot = `sha256-${'a'.repeat(64)}`;
  const frontierDigest = `sha256-${'b'.repeat(64)}`;
  const selectionPolicyDigests = {
    plain: `sha256-${'c'.repeat(64)}`,
  };
  const plan = {
    version: 2,
    taskDigest: splitPlan.taskDigest,
    splitDigest: splitPlan.splitDigest,
    modelIds: models.map((m) => m.id),
    variantIds: variants,
    behaviorRoot,
    selectionPolicyDigests,
    frontierDigest,
  };
  const runPlanDigest = digestDomain(
    'reflex-benchmark-plan',
    canonicalCbor(plan)
  );
  return {
    schema: 'knolo.reflex.benchmark/v2',
    modelInferenceRun,
    benchmark: {
      datasetClass: 'development',
      datasetKind: 'synthetic-test',
      taskDigest: splitPlan.taskDigest,
      splitDigest: splitPlan.splitDigest,
      splitPlan,
    },
    variants,
    models,
    runs,
    pack: { behaviorRoot },
    selectionPolicyDigests,
    mrs: { frontierDigest },
    runPlanDigest,
  };
}

function makeRun(modelId, totalTasks = 12) {
  return {
    model: { id: modelId },
    variants: [
      { id: 'plain', all: { totalTasks } },
      { id: 'full-reflex', all: { totalTasks } },
      { id: 'mrs-reflex', all: { totalTasks } },
    ],
  };
}

test('accepts valid report when runs uniquely match all declared models', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-bench-ok-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const report = makeReport({
    models: [{ id: 'model-a' }, { id: 'model-b' }],
    runs: [makeRun('model-a'), makeRun('model-b')],
  });
  const checked = verifyReflexBenchmarkReport(report);
  assert.deepEqual(checked.modelIds, ['model-a', 'model-b']);
  assert.equal(checked.runCount, 2);

  const fp = path.join(dir, 'report.json');
  writeFileSync(fp, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  const res = spawnSync(process.execPath, [checkerScript, fp], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  assert.match(res.stdout, /Reflex benchmark reproducibility check passed/);
});

test('rejects unlisted model runs even when run count and runPlanDigest match', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-bench-unlisted-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const report = makeReport({
    models: [{ id: 'model-a' }, { id: 'model-b' }],
    runs: [makeRun('unlisted-evil-model'), makeRun('unlisted-evil-model')],
  });
  assert.throws(
    () => verifyReflexBenchmarkReport(report),
    /undeclared model id: unlisted-evil-model/
  );

  const fp = path.join(dir, 'bad.json');
  writeFileSync(fp, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  const res = spawnSync(process.execPath, [checkerScript, fp], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /undeclared model id/);
});

test('rejects duplicate runs for one declared model that omit another declared model', () => {
  const report = makeReport({
    models: [{ id: 'model-a' }, { id: 'model-b' }],
    runs: [makeRun('model-a'), makeRun('model-a')],
  });
  assert.throws(
    () => verifyReflexBenchmarkReport(report),
    /Duplicate benchmark run for model id: model-a/
  );
});

test('rejects duplicate or blank declared model ids, revoked Proxy, and -0 minimumProductionTasks', () => {
  const dupModels = makeReport({
    models: [{ id: 'model-a' }, { id: 'model-a' }],
    runs: [makeRun('model-a'), makeRun('model-a')],
  });
  assert.throws(
    () => verifyReflexBenchmarkReport(dupModels),
    /Duplicate declared benchmark model id: model-a/
  );

  const blankModel = makeReport({
    models: [{ id: '   ' }],
    runs: [makeRun('   ')],
  });
  assert.throws(
    () => verifyReflexBenchmarkReport(blankModel),
    /requires a non-empty string id/
  );

  const negZeroMin = makeReport({
    models: [{ id: 'model-a' }],
    runs: [makeRun('model-a')],
  });
  negZeroMin.benchmark.minimumProductionTasks = -0;
  assert.throws(
    () => verifyReflexBenchmarkReport(negZeroMin),
    /minimumProductionTasks/
  );

  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(
    () => verifyReflexBenchmarkReport(revoked),
    /Benchmark report must be a JSON object/
  );
});

test('rejects prototype-stripped Error, WeakRef, FinalizationRegistry, Promise, and toStringTag exotics', () => {
  const strippedError = Object.assign(
    Object.setPrototypeOf(new Error('boom'), null),
    { id: 'm1' }
  );
  const reportErr = makeReport({
    models: [{ id: 'm1' }],
    runs: [makeRun('m1')],
  });
  reportErr.models = [strippedError];
  assert.throws(
    () => verifyReflexBenchmarkReport(reportErr),
    /must be a plain object/
  );

  const strippedWeakRef = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), null),
    makeRun('m1')
  );
  const reportWeak = makeReport({
    models: [{ id: 'm1' }],
    runs: [makeRun('m1')],
  });
  reportWeak.runs = [strippedWeakRef];
  assert.throws(
    () => verifyReflexBenchmarkReport(reportWeak),
    /must be a plain object/
  );

  const strippedReg = Object.assign(
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    { id: 'm1' }
  );
  const reportReg = makeReport({
    models: [{ id: 'm1' }],
    runs: [makeRun('m1')],
  });
  reportReg.models = [strippedReg];
  assert.throws(
    () => verifyReflexBenchmarkReport(reportReg),
    /must be a plain object/
  );

  const strippedPromise = Object.assign(
    Object.setPrototypeOf(Promise.resolve(1), null),
    { id: 'm1' }
  );
  const reportPromise = makeReport({
    models: [{ id: 'm1' }],
    runs: [makeRun('m1')],
  });
  reportPromise.models = [strippedPromise];
  assert.throws(
    () => verifyReflexBenchmarkReport(reportPromise),
    /must be a plain object/
  );

  const taggedObj = { id: 'm1', [Symbol.toStringTag]: 'CustomTag' };
  const reportTagged = makeReport({
    models: [{ id: 'm1' }],
    runs: [makeRun('m1')],
  });
  reportTagged.models = [taggedObj];
  assert.throws(
    () => verifyReflexBenchmarkReport(reportTagged),
    /must be a plain object/
  );
});

test('reads benchmark.taskDigest, splitDigest, and variant.id only once (eliminating getter TOCTOU)', () => {
  const report = makeReport({
    models: [{ id: 'model-a' }],
    runs: [makeRun('model-a')],
  });
  const realTaskDigest = report.benchmark.taskDigest;
  const forgedTaskDigest = `sha256-${'f'.repeat(64)}`;
  let taskDigestReads = 0;

  // Forge runPlanDigest using the second-read value; with single-read snapshotting,
  // taskDigest is read once and hashed with realTaskDigest, so the forged digest fails.
  const forgedPlan = {
    version: 2,
    taskDigest: forgedTaskDigest,
    splitDigest: report.benchmark.splitDigest,
    modelIds: ['model-a'],
    variantIds: ['plain', 'full-reflex', 'mrs-reflex'],
    behaviorRoot: report.pack.behaviorRoot,
    selectionPolicyDigests: report.selectionPolicyDigests,
    frontierDigest: report.mrs.frontierDigest,
  };
  report.runPlanDigest = digestDomain(
    'reflex-benchmark-plan',
    canonicalCbor(forgedPlan)
  );
  Object.defineProperty(report.benchmark, 'taskDigest', {
    enumerable: true,
    configurable: true,
    get() {
      taskDigestReads += 1;
      return taskDigestReads === 1 ? realTaskDigest : forgedTaskDigest;
    },
  });

  assert.throws(
    () => verifyReflexBenchmarkReport(report),
    /Benchmark run-plan digest mismatch/
  );
  assert.equal(taskDigestReads, 1);

  // Also check variant.id is read only once.
  const report2 = makeReport({
    models: [{ id: 'model-a' }],
    runs: [makeRun('model-a')],
  });
  let variantIdReads = 0;
  Object.defineProperty(report2.runs[0].variants[0], 'id', {
    enumerable: true,
    configurable: true,
    get() {
      variantIdReads += 1;
      return variantIdReads === 1 ? 'plain' : 'tampered';
    },
  });
  verifyReflexBenchmarkReport(report2);
  assert.equal(variantIdReads, 1);
});

test('rejects non-JSON-serializable BigInt or circular variant entries cleanly without raw JSON.stringify TypeError', () => {
  const reportBig = makeReport({
    models: [{ id: 'model-a' }],
    runs: [makeRun('model-a')],
  });
  reportBig.variants = [1n, 2n, 3n];
  assert.throws(
    () => verifyReflexBenchmarkReport(reportBig),
    /Benchmark variant order is invalid/
  );

  const reportRunBig = makeReport({
    models: [{ id: 'model-a' }],
    runs: [makeRun('model-a')],
  });
  reportRunBig.runs[0].variants[0].id = 1n;
  assert.throws(
    () => verifyReflexBenchmarkReport(reportRunBig),
    /Benchmark variant ordering is invalid for model-a/
  );
});
