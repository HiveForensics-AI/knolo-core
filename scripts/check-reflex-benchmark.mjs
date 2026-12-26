import fs from 'node:fs/promises';
import process from 'node:process';
import {
  canonicalCbor,
  digestDomain,
} from '@knolo/core';
import {
  assignReflexBenchmarkSplitsV1,
  validateReflexBenchmarkSplitPlanV1,
} from '../packages/reflex/dist/index.js';

const MAX_REPORT_BYTES = 32 * 1024 * 1024;
const reportPath = process.argv[2];
if (!reportPath || reportPath.includes('\0'))
  throw new Error(
    'Usage: node scripts/check-reflex-benchmark.mjs <report.json>'
  );
const reportStat = await fs.stat(reportPath);
if (!reportStat.isFile())
  throw new Error(`Benchmark report path is not a regular file: ${reportPath}`);
if (reportStat.size > MAX_REPORT_BYTES)
  throw new Error(`Benchmark report exceeds 32 MiB limit: ${reportPath}`);
const report = JSON.parse(await fs.readFile(reportPath, 'utf8'));
if (
  !report ||
  typeof report !== 'object' ||
  Array.isArray(report) ||
  report.schema !== 'knolo.reflex.benchmark/v2'
)
  throw new Error('Unsupported Reflex benchmark report schema.');
if (
  !report.benchmark ||
  typeof report.benchmark !== 'object' ||
  Array.isArray(report.benchmark) ||
  !report.pack ||
  typeof report.pack !== 'object' ||
  Array.isArray(report.pack) ||
  !report.mrs ||
  typeof report.mrs !== 'object' ||
  Array.isArray(report.mrs)
)
  throw new Error('Benchmark report is missing required benchmark, pack, or mrs sections.');
validateReflexBenchmarkSplitPlanV1(report.benchmark.splitPlan);
if (
  report.benchmark.taskDigest !== report.benchmark.splitPlan.taskDigest ||
  report.benchmark.splitDigest !== report.benchmark.splitPlan.splitDigest
)
  throw new Error('Benchmark report and split-plan digests disagree.');
if (
  report.benchmark.datasetClass === 'production-candidate' &&
  report.benchmark.datasetKind !== 'production'
)
  throw new Error(
    'Production-candidate benchmark must use a dataset wrapper with kind "production".'
  );
if (
  report.benchmark.datasetClass === 'production-candidate' &&
  report.benchmark.splitPlan.tasks.length <
    (report.benchmark.minimumProductionTasks ?? 500)
)
  throw new Error('Production-candidate benchmark is below the minimum task count.');
const expectedTasks = assignReflexBenchmarkSplitsV1(
  report.benchmark.splitPlan.tasks.map(({ split: _split, ...task }) => task)
);
if (JSON.stringify(expectedTasks.tasks) !== JSON.stringify(report.benchmark.splitPlan.tasks))
  throw new Error('Benchmark task ordering or split assignment is not reproducible.');
const expectedVariants = ['plain', 'full-reflex', 'mrs-reflex'];
if (JSON.stringify(report.variants) !== JSON.stringify(expectedVariants))
  throw new Error('Benchmark variant order is invalid.');
if (!Array.isArray(report.models) || !Array.isArray(report.runs))
  throw new Error('Benchmark models and runs are required.');
if (report.modelInferenceRun && report.runs.length !== report.models.length)
  throw new Error('Benchmark run count does not match model count.');
for (const run of report.runs) {
  if (JSON.stringify(run.variants.map((variant) => variant.id)) !== JSON.stringify(expectedVariants))
    throw new Error(`Benchmark variant ordering is invalid for ${run.model.id}.`);
  for (const variant of run.variants) {
    if (variant.all.totalTasks !== report.benchmark.splitPlan.tasks.length)
      throw new Error(`Benchmark task count is invalid for ${run.model.id}/${variant.id}.`);
  }
}
const plan = {
  version: 2,
  taskDigest: report.benchmark.taskDigest,
  splitDigest: report.benchmark.splitDigest,
  modelIds: report.models.map((model) => model.id),
  variantIds: report.variants,
  behaviorRoot: report.pack.behaviorRoot,
  selectionPolicyDigests: report.selectionPolicyDigests,
  frontierDigest: report.mrs.frontierDigest,
};
if (Object.hasOwn(report.benchmark, 'generationOptions'))
  plan.generationOptions = report.benchmark.generationOptions;
if (Object.hasOwn(report.benchmark, 'thinking'))
  plan.thinking = report.benchmark.thinking;
const expectedPlanDigest = digestDomain(
  'reflex-benchmark-plan',
  canonicalCbor(plan)
);
if (expectedPlanDigest !== report.runPlanDigest)
  throw new Error('Benchmark run-plan digest mismatch.');
console.log(`Reflex benchmark reproducibility check passed: ${reportPath}`);
