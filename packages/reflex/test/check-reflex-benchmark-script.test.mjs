import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { canonicalCbor, digestDomain } from '@knolo/core';
import { assignReflexBenchmarkSplitsV1 } from '../dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const scriptPath = path.join(repoRoot, 'scripts/check-reflex-benchmark.mjs');

function makeReport(overrides = {}) {
  const tasks = Array.from({ length: 10 }, (_, idx) => ({
    id: `t-${idx + 1}`,
    family: `fam-${idx % 5}`,
    query: `query ${idx + 1}`,
  }));
  const splitPlan = assignReflexBenchmarkSplitsV1(tasks);
  const variants = ['plain', 'full-reflex', 'mrs-reflex'];
  const models = [{ id: 'model-a' }];
  const behaviorRoot = `sha256-${'11'.repeat(32)}`;
  const selectionPolicyDigests = {
    full: `sha256-${'22'.repeat(32)}`,
    mrs: `sha256-${'33'.repeat(32)}`,
  };
  const frontierDigest = `sha256-${'44'.repeat(32)}`;
  const benchmark = {
    datasetClass: 'development',
    datasetKind: 'synthetic-test',
    minimumProductionTasks: 500,
    taskDigest: splitPlan.taskDigest,
    splitDigest: splitPlan.splitDigest,
    splitPlan,
    ...(overrides.benchmark ?? {}),
  };
  const plan = {
    version: 2,
    taskDigest: benchmark.taskDigest,
    splitDigest: benchmark.splitDigest,
    modelIds: models.map((m) => m.id),
    variantIds: variants,
    behaviorRoot,
    selectionPolicyDigests,
    frontierDigest,
  };
  if (Object.hasOwn(benchmark, 'generationOptions')) {
    plan.generationOptions = benchmark.generationOptions;
  }
  if (Object.hasOwn(benchmark, 'thinking')) {
    plan.thinking = benchmark.thinking;
  }
  const runPlanDigest = digestDomain(
    'reflex-benchmark-plan',
    canonicalCbor(plan)
  );
  return {
    schema: 'knolo.reflex.benchmark/v2',
    benchmark,
    variants,
    models,
    modelInferenceRun: true,
    runs: [
      {
        model: { id: 'model-a' },
        variants: variants.map((id) => ({
          id,
          all: { totalTasks: splitPlan.tasks.length },
        })),
      },
    ],
    pack: { behaviorRoot },
    selectionPolicyDigests,
    mrs: { frontierDigest },
    runPlanDigest,
    ...overrides.top,
  };
}

function runScript(args) {
  return execFileSync(process.execPath, [scriptPath, ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

test('check-reflex-benchmark rejects extra args, flags, non-object JSON, and forged minimumProductionTasks', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-bench-check-'));
  try {
    const validPath = path.join(dir, 'valid.json');
    writeFileSync(validPath, JSON.stringify(makeReport()), 'utf8');
    assert.match(runScript([validPath]), /reproducibility check passed/);

    // Extra positional argument must be rejected
    assert.throws(
      () => runScript([validPath, 'extra-arg']),
      /Usage: node scripts\/check-reflex-benchmark\.mjs <report\.json>/
    );

    // Unknown flag must be rejected cleanly
    assert.throws(
      () => runScript(['--unknown']),
      /Usage: node scripts\/check-reflex-benchmark\.mjs <report\.json>/
    );

    // Null JSON report must fail with clear report validation error (not raw TypeError)
    const nullPath = path.join(dir, 'null.json');
    writeFileSync(nullPath, 'null', 'utf8');
    assert.throws(
      () => runScript([nullPath]),
      /Benchmark report must be a JSON object/
    );

    // Lowering minimumProductionTasks below 500 must NOT allow small production-candidate reports
    const forgedProdPath = path.join(dir, 'forged-prod.json');
    writeFileSync(
      forgedProdPath,
      JSON.stringify(
        makeReport({
          benchmark: {
            datasetClass: 'production-candidate',
            datasetKind: 'production',
            minimumProductionTasks: 1,
          },
        })
      ),
      'utf8'
    );
    assert.throws(
      () => runScript([forgedProdPath]),
      /minimumProductionTasks|minimum task count/i
    );

    // Malformed run entry must fail with clear validation error
    const badRunPath = path.join(dir, 'bad-run.json');
    writeFileSync(
      badRunPath,
      JSON.stringify(makeReport({ top: { runs: [null] } })),
      'utf8'
    );
    assert.throws(
      () => runScript([badRunPath]),
      /Benchmark run entry must be a JSON object/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('checkReflexBenchmarkReport rejects custom-prototype, exotic-brand, and revoked-Proxy inputs while accepting null-prototype reports', async () => {
  const { checkReflexBenchmarkReport } =
    await import('../../../scripts/check-reflex-benchmark.mjs');
  const report = makeReport();

  const nullProtoReport = Object.assign(Object.create(null), {
    ...report,
    benchmark: Object.assign(Object.create(null), report.benchmark),
  });
  assert.doesNotThrow(() => checkReflexBenchmarkReport(nullProtoReport));

  const inheritedProto = {
    generationOptions: { temperature: 9 },
    thinking: true,
  };
  const customProtoBenchmark = Object.assign(
    Object.create(inheritedProto),
    report.benchmark
  );
  assert.throws(
    () =>
      checkReflexBenchmarkReport({
        ...report,
        benchmark: customProtoBenchmark,
      }),
    /Benchmark metadata must be a JSON object/
  );

  const strippedWeakRef = new WeakRef({});
  Object.setPrototypeOf(strippedWeakRef, Object.prototype);
  assert.throws(
    () => checkReflexBenchmarkReport(strippedWeakRef),
    /Benchmark report must be a JSON object/
  );

  const strippedRegistry = new FinalizationRegistry(() => {});
  Object.setPrototypeOf(strippedRegistry, Object.prototype);
  assert.throws(
    () => checkReflexBenchmarkReport(strippedRegistry),
    /Benchmark report must be a JSON object/
  );

  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.throws(
    () => checkReflexBenchmarkReport(revoked.proxy),
    /Benchmark report must be a JSON object/
  );
});
