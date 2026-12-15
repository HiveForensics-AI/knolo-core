import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import {
  assignReflexBenchmarkSplitsV1,
  validateReflexBenchmarkDatasetEnvelopeV1,
  validateReflexBenchmarkDatasetV1,
} from '../packages/reflex/dist/index.js';

const USAGE = 'Usage: node scripts/check-reflex-dataset.mjs <tasks.json>';

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function checkReflexDatasetInput(parsed) {
  if (!Array.isArray(parsed) && !isPlainObject(parsed)) {
    throw new Error(
      'Benchmark dataset file must contain a JSON array or dataset envelope object.'
    );
  }
  const tasks = Array.isArray(parsed) ? parsed : parsed.tasks;
  if (!Array.isArray(parsed)) validateReflexBenchmarkDatasetEnvelopeV1(parsed);
  const plan = assignReflexBenchmarkSplitsV1(tasks);
  validateReflexBenchmarkDatasetV1(plan);
  const datasetKind = Array.isArray(parsed)
    ? null
    : Object.hasOwn(parsed, 'kind')
      ? (parsed.kind ?? null)
      : null;
  return {
    schema: 'knolo.reflex.production-dataset-check/v1',
    tasks: plan.tasks.length,
    counts: plan.counts,
    taskDigest: plan.taskDigest,
    splitDigest: plan.splitDigest,
    status:
      datasetKind === 'production'
        ? 'eligible'
        : datasetKind === 'synthetic-test'
          ? 'synthetic-test-only'
          : datasetKind === 'public-seed'
            ? 'public-seed-only'
            : 'unclassified-only',
    datasetKind,
  };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1 || !args[0] || args[0].startsWith('-')) {
    throw new Error(USAGE);
  }
  const datasetPath = args[0];
  let parsed;
  try {
    parsed = JSON.parse(await fs.readFile(datasetPath, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new Error(
        `Benchmark dataset file not found: ${datasetPath}. Supply a real frozen task dataset JSON file.`,
        { cause: error }
      );
    }
    throw error;
  }
  console.log(JSON.stringify(checkReflexDatasetInput(parsed), null, 2));
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  await main();
}
