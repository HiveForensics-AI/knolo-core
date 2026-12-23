import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { canonicalCbor, digestDomain } from '@knolo/core';
import {
  assignReflexBenchmarkSplitsV1,
  validateReflexBenchmarkSplitPlanV1,
} from '../packages/reflex/dist/index.js';

const USAGE = 'Usage: node scripts/check-reflex-benchmark.mjs <report.json>';
const MIN_PRODUCTION_TASKS = 500;
const EXPECTED_VARIANTS = ['plain', 'full-reflex', 'mrs-reflex'];
const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const ARRAY_IS_ARRAY = Array.isArray;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const DATA_VIEW_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_GET = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const BOXED_BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BOXED_NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOXED_STRING_VALUE_OF = String.prototype.valueOf;
const BOXED_BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const BOXED_SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const ERROR_IS_ERROR =
  typeof Error.isError === 'function' ? Error.isError : undefined;
const NOOP = () => {};

function hasExoticBrand(value) {
  if (ERROR_IS_ERROR !== undefined) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {}
  if (REGEXP_SOURCE_GET !== undefined) {
    try {
      REGEXP_SOURCE_GET.call(value);
      return true;
    } catch {}
  }
  if (MAP_SIZE_GET !== undefined) {
    try {
      MAP_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (SET_SIZE_GET !== undefined) {
    try {
      SET_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (ARRAY_BUFFER_BYTE_LENGTH_GET !== undefined) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {}
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET !== undefined) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {}
  }
  if (DATA_VIEW_BYTE_LENGTH_GET !== undefined) {
    try {
      DATA_VIEW_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {}
  }
  if (TYPED_ARRAY_TAG_GET !== undefined) {
    try {
      if (TYPED_ARRAY_TAG_GET.call(value) !== undefined) return true;
    } catch {}
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {}
  try {
    WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {}
  try {
    WEAK_SET_HAS.call(value, value);
    return true;
  } catch {}
  if (WEAK_REF_DEREF !== undefined) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER !== undefined) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, value);
      return true;
    } catch {}
  }
  try {
    BOXED_BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_NUMBER_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_STRING_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_BIGINT_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    if (HAS_OWN.call(value, Symbol.toStringTag)) return true;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  return false;
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  let proto;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    proto = OBJ_GET_PROTO(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) {
    return false;
  }
  return !hasExoticBrand(value);
}

function isDenseArray(value) {
  try {
    if (!ARRAY_IS_ARRAY(value)) return false;
    for (let i = 0; i < value.length; i += 1) {
      if (!HAS_OWN.call(value, i)) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function checkReflexBenchmarkReport(report) {
  if (!isPlainObject(report)) {
    throw new Error('Benchmark report must be a JSON object.');
  }
  if (report.schema !== 'knolo.reflex.benchmark/v2') {
    throw new Error('Unsupported Reflex benchmark report schema.');
  }
  if (!isPlainObject(report.benchmark)) {
    throw new Error('Benchmark metadata must be a JSON object.');
  }
  validateReflexBenchmarkSplitPlanV1(report.benchmark.splitPlan);
  if (
    report.benchmark.taskDigest !== report.benchmark.splitPlan.taskDigest ||
    report.benchmark.splitDigest !== report.benchmark.splitPlan.splitDigest
  ) {
    throw new Error('Benchmark report and split-plan digests disagree.');
  }
  if (
    report.benchmark.datasetClass === 'production-candidate' &&
    report.benchmark.datasetKind !== 'production'
  ) {
    throw new Error(
      'Production-candidate benchmark must use a dataset wrapper with kind "production".'
    );
  }
  const hasMinTasks = Object.hasOwn(report.benchmark, 'minimumProductionTasks');
  const minProductionTasks =
    hasMinTasks && report.benchmark.minimumProductionTasks !== undefined
      ? report.benchmark.minimumProductionTasks
      : MIN_PRODUCTION_TASKS;
  if (
    typeof minProductionTasks !== 'number' ||
    !Number.isSafeInteger(minProductionTasks) ||
    minProductionTasks < MIN_PRODUCTION_TASKS
  ) {
    throw new Error(
      `Benchmark minimumProductionTasks must be an integer >= ${MIN_PRODUCTION_TASKS}.`
    );
  }
  if (
    report.benchmark.datasetClass === 'production-candidate' &&
    report.benchmark.splitPlan.tasks.length < minProductionTasks
  ) {
    throw new Error(
      'Production-candidate benchmark is below the minimum task count.'
    );
  }
  const expectedTasks = assignReflexBenchmarkSplitsV1(
    report.benchmark.splitPlan.tasks.map(({ split: _split, ...task }) => task)
  );
  if (
    JSON.stringify(expectedTasks.tasks) !==
    JSON.stringify(report.benchmark.splitPlan.tasks)
  ) {
    throw new Error(
      'Benchmark task ordering or split assignment is not reproducible.'
    );
  }
  if (
    !isDenseArray(report.variants) ||
    JSON.stringify(report.variants) !== JSON.stringify(EXPECTED_VARIANTS)
  ) {
    throw new Error('Benchmark variant order is invalid.');
  }
  if (!isDenseArray(report.models) || !isDenseArray(report.runs)) {
    throw new Error('Benchmark models and runs are required.');
  }
  for (const model of report.models) {
    if (!isPlainObject(model) || typeof model.id !== 'string' || !model.id) {
      throw new Error('Benchmark model entry must have a non-empty string id.');
    }
  }
  if (
    Object.hasOwn(report, 'modelInferenceRun') &&
    report.modelInferenceRun !== undefined &&
    typeof report.modelInferenceRun !== 'boolean'
  ) {
    throw new Error('Benchmark modelInferenceRun must be a boolean.');
  }
  if (report.modelInferenceRun && report.runs.length !== report.models.length) {
    throw new Error('Benchmark run count does not match model count.');
  }
  for (const run of report.runs) {
    if (!isPlainObject(run)) {
      throw new Error('Benchmark run entry must be a JSON object.');
    }
    if (!isPlainObject(run.model) || typeof run.model.id !== 'string') {
      throw new Error('Benchmark run model must be a JSON object with an id.');
    }
    if (
      !isDenseArray(run.variants) ||
      run.variants.some((variant) => !isPlainObject(variant)) ||
      JSON.stringify(run.variants.map((variant) => variant.id)) !==
        JSON.stringify(EXPECTED_VARIANTS)
    ) {
      throw new Error(
        `Benchmark variant ordering is invalid for ${run.model.id}.`
      );
    }
    for (const variant of run.variants) {
      if (
        !isPlainObject(variant.all) ||
        variant.all.totalTasks !== report.benchmark.splitPlan.tasks.length
      ) {
        throw new Error(
          `Benchmark task count is invalid for ${run.model.id}/${variant.id}.`
        );
      }
    }
  }
  if (!isPlainObject(report.pack) || typeof report.pack.behaviorRoot !== 'string') {
    throw new Error('Benchmark pack metadata is invalid.');
  }
  if (!isPlainObject(report.mrs) || typeof report.mrs.frontierDigest !== 'string') {
    throw new Error('Benchmark MRS metadata is invalid.');
  }
  if (!isPlainObject(report.selectionPolicyDigests)) {
    throw new Error('Benchmark selectionPolicyDigests must be a JSON object.');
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
  if (
    Object.hasOwn(report.benchmark, 'generationOptions') &&
    report.benchmark.generationOptions !== undefined
  ) {
    plan.generationOptions = report.benchmark.generationOptions;
  }
  if (
    Object.hasOwn(report.benchmark, 'thinking') &&
    report.benchmark.thinking !== undefined
  ) {
    plan.thinking = report.benchmark.thinking;
  }
  const expectedPlanDigest = digestDomain(
    'reflex-benchmark-plan',
    canonicalCbor(plan)
  );
  if (expectedPlanDigest !== report.runPlanDigest) {
    throw new Error('Benchmark run-plan digest mismatch.');
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1 || !args[0] || args[0].startsWith('-')) {
    throw new Error(USAGE);
  }
  const reportPath = args[0];
  const report = JSON.parse(await fs.readFile(reportPath, 'utf8'));
  checkReflexBenchmarkReport(report);
  console.log(`Reflex benchmark reproducibility check passed: ${reportPath}`);
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  await main();
}
