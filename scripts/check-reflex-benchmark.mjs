import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { types } from 'node:util';
import { canonicalCbor, digestDomain } from '@knolo/core';
import {
  assignReflexBenchmarkSplitsV1,
  validateReflexBenchmarkSplitPlanV1,
} from '../packages/reflex/dist/index.js';

const utf8Decoder = new TextDecoder('utf-8', { fatal: true });
const EXPECTED_VARIANTS = ['plain', 'full-reflex', 'mrs-reflex'];
const weakRefDeref =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : null;
const finalizationUnregister =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : null;
const objectToString = Object.prototype.toString;

function hasExoticBuiltInBrand(value) {
  try {
    if (
      types.isNativeError(value) ||
      types.isDate(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isRegExp(value) ||
      types.isPromise(value) ||
      types.isArrayBufferView(value) ||
      types.isAnyArrayBuffer(value) ||
      types.isBoxedPrimitive(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isExternal(value)
    ) {
      return true;
    }
  } catch {
    return true;
  }
  if (weakRefDeref) {
    try {
      weakRefDeref.call(value);
      return true;
    } catch {
      // Not a WeakRef.
    }
  }
  if (finalizationUnregister) {
    try {
      finalizationUnregister.call(value, {});
      return true;
    } catch {
      // Not a FinalizationRegistry.
    }
  }
  try {
    if (Object.hasOwn(value, Symbol.toStringTag)) {
      return true;
    }
    if (objectToString.call(value) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  return false;
}

function isPlainRecord(value) {
  if (value === null || value === undefined || typeof value !== 'object') {
    return false;
  }
  let proto;
  try {
    if (Array.isArray(value)) return false;
    proto = Object.getPrototypeOf(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) {
    return false;
  }
  return !hasExoticBuiltInBrand(value);
}

function readOwnEntry(obj, key) {
  try {
    if (!Object.hasOwn(obj, key)) {
      return { present: false, value: undefined };
    }
    return { present: true, value: obj[key] };
  } catch {
    throw new Error(`Benchmark field "${key}" is not readable.`);
  }
}

function ownProp(obj, key) {
  return readOwnEntry(obj, key).value;
}

function readDenseArray(value, errorMessage) {
  let len;
  try {
    if (!Array.isArray(value)) throw new Error(errorMessage);
    len = value.length;
  } catch {
    throw new Error(errorMessage);
  }
  if (
    typeof len !== 'number' ||
    Object.is(len, -0) ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    len > 100_000
  ) {
    throw new Error(errorMessage);
  }
  const out = [];
  for (let i = 0; i < len; i += 1) {
    let has;
    let item;
    try {
      has = Object.hasOwn(value, i);
      item = has ? value[i] : undefined;
    } catch {
      throw new Error(errorMessage);
    }
    if (!has) throw new Error(errorMessage);
    out.push(item);
  }
  return out;
}

function matchesExpectedVariants(values) {
  return (
    values.length === EXPECTED_VARIANTS.length &&
    values.every((value, index) => value === EXPECTED_VARIANTS[index])
  );
}

function requireModelId(entry, context) {
  if (!isPlainRecord(entry)) {
    throw new Error(`Benchmark ${context} entry must be a plain object.`);
  }
  const id = ownProp(entry, 'id');
  if (typeof id !== 'string' || !id.trim()) {
    throw new Error(`Benchmark ${context} requires a non-empty string id.`);
  }
  return id;
}

export function verifyReflexBenchmarkReport(report) {
  if (!isPlainRecord(report)) {
    throw new Error('Benchmark report must be a JSON object.');
  }
  if (ownProp(report, 'schema') !== 'knolo.reflex.benchmark/v2') {
    throw new Error('Unsupported Reflex benchmark report schema.');
  }
  const benchmark = ownProp(report, 'benchmark');
  if (!isPlainRecord(benchmark)) {
    throw new Error('Benchmark report metadata is required.');
  }
  const splitPlan = ownProp(benchmark, 'splitPlan');
  validateReflexBenchmarkSplitPlanV1(splitPlan);

  // Single-read snapshots prevent double-read getter TOCTOU between validation and hashing.
  const taskDigest = ownProp(benchmark, 'taskDigest');
  const splitDigest = ownProp(benchmark, 'splitDigest');
  if (
    taskDigest !== splitPlan.taskDigest ||
    splitDigest !== splitPlan.splitDigest
  ) {
    throw new Error('Benchmark report and split-plan digests disagree.');
  }
  const datasetClass = ownProp(benchmark, 'datasetClass');
  const datasetKind = ownProp(benchmark, 'datasetKind');
  if (datasetClass === 'production-candidate' && datasetKind !== 'production') {
    throw new Error(
      'Production-candidate benchmark must use a dataset wrapper with kind "production".'
    );
  }
  const rawMinTasks = ownProp(benchmark, 'minimumProductionTasks');
  const minTasks = rawMinTasks === undefined ? 500 : rawMinTasks;
  if (
    typeof minTasks !== 'number' ||
    Object.is(minTasks, -0) ||
    !Number.isSafeInteger(minTasks) ||
    minTasks < 0
  ) {
    throw new Error(
      'Benchmark minimumProductionTasks must be a non-negative integer.'
    );
  }
  if (
    datasetClass === 'production-candidate' &&
    splitPlan.tasks.length < minTasks
  ) {
    throw new Error(
      'Production-candidate benchmark is below the minimum task count.'
    );
  }
  const expectedTasks = assignReflexBenchmarkSplitsV1(
    splitPlan.tasks.map(({ split: _split, ...task }) => task)
  );
  if (JSON.stringify(expectedTasks.tasks) !== JSON.stringify(splitPlan.tasks)) {
    throw new Error(
      'Benchmark task ordering or split assignment is not reproducible.'
    );
  }
  const reportVariants = readDenseArray(
    ownProp(report, 'variants'),
    'Benchmark variant order is invalid.'
  );
  if (!matchesExpectedVariants(reportVariants)) {
    throw new Error('Benchmark variant order is invalid.');
  }

  const models = readDenseArray(
    ownProp(report, 'models'),
    'Benchmark models and runs are required.'
  );
  const runs = readDenseArray(
    ownProp(report, 'runs'),
    'Benchmark models and runs are required.'
  );

  const declaredModelIds = [];
  const declaredModelIdSet = new Set();
  for (const model of models) {
    const id = requireModelId(model, 'model');
    if (declaredModelIdSet.has(id)) {
      throw new Error(`Duplicate declared benchmark model id: ${id}.`);
    }
    declaredModelIdSet.add(id);
    declaredModelIds.push(id);
  }

  const modelInferenceRun = Boolean(ownProp(report, 'modelInferenceRun'));
  if (modelInferenceRun && runs.length !== models.length) {
    throw new Error('Benchmark run count does not match model count.');
  }

  const seenRunModelIds = new Set();
  for (const run of runs) {
    if (!isPlainRecord(run)) {
      throw new Error('Benchmark run entry must be a plain object.');
    }
    const runModelId = requireModelId(ownProp(run, 'model'), 'run.model');
    if (!declaredModelIdSet.has(runModelId)) {
      throw new Error(
        `Benchmark run references undeclared model id: ${runModelId}.`
      );
    }
    if (seenRunModelIds.has(runModelId)) {
      throw new Error(`Duplicate benchmark run for model id: ${runModelId}.`);
    }
    seenRunModelIds.add(runModelId);

    const runVariants = readDenseArray(
      ownProp(run, 'variants'),
      `Benchmark variant ordering is invalid for ${runModelId}.`
    );
    const snapshottedVariants = runVariants.map((variant) => {
      if (!isPlainRecord(variant)) {
        throw new Error(
          `Benchmark variant ordering is invalid for ${runModelId}.`
        );
      }
      const id = ownProp(variant, 'id');
      const allStats = ownProp(variant, 'all');
      const totalTasks = isPlainRecord(allStats)
        ? ownProp(allStats, 'totalTasks')
        : undefined;
      return { id, totalTasks };
    });
    if (!matchesExpectedVariants(snapshottedVariants.map((entry) => entry.id))) {
      throw new Error(
        `Benchmark variant ordering is invalid for ${runModelId}.`
      );
    }
    for (const entry of snapshottedVariants) {
      if (
        Object.is(entry.totalTasks, -0) ||
        entry.totalTasks !== splitPlan.tasks.length
      ) {
        throw new Error(
          `Benchmark task count is invalid for ${runModelId}/${entry.id}.`
        );
      }
    }
  }

  if (modelInferenceRun) {
    for (const id of declaredModelIds) {
      if (!seenRunModelIds.has(id)) {
        throw new Error(`Benchmark is missing run for declared model: ${id}.`);
      }
    }
  }

  const pack = ownProp(report, 'pack');
  const mrs = ownProp(report, 'mrs');
  const plan = {
    version: 2,
    taskDigest,
    splitDigest,
    modelIds: declaredModelIds,
    variantIds: reportVariants,
    behaviorRoot: isPlainRecord(pack) ? ownProp(pack, 'behaviorRoot') : undefined,
    selectionPolicyDigests: ownProp(report, 'selectionPolicyDigests'),
    frontierDigest: isPlainRecord(mrs)
      ? ownProp(mrs, 'frontierDigest')
      : undefined,
  };
  const genOptsEntry = readOwnEntry(benchmark, 'generationOptions');
  if (genOptsEntry.present) {
    plan.generationOptions = genOptsEntry.value;
  }
  const thinkingEntry = readOwnEntry(benchmark, 'thinking');
  if (thinkingEntry.present) {
    plan.thinking = thinkingEntry.value;
  }
  const expectedPlanDigest = digestDomain(
    'reflex-benchmark-plan',
    canonicalCbor(plan)
  );
  if (expectedPlanDigest !== ownProp(report, 'runPlanDigest')) {
    throw new Error('Benchmark run-plan digest mismatch.');
  }
  return {
    modelIds: declaredModelIds,
    runCount: runs.length,
    runPlanDigest: expectedPlanDigest,
  };
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  const reportPath = process.argv[2];
  if (!reportPath) {
    throw new Error(
      'Usage: node scripts/check-reflex-benchmark.mjs <report.json>'
    );
  }
  const rawBytes = await fs.readFile(reportPath);
  const report = JSON.parse(utf8Decoder.decode(rawBytes));
  verifyReflexBenchmarkReport(report);
  console.log(`Reflex benchmark reproducibility check passed: ${reportPath}`);
}
