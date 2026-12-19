import fs from 'node:fs/promises';
import {
  assignReflexBenchmarkSplitsV1,
  validateReflexBenchmarkDatasetEnvelopeV1,
  validateReflexBenchmarkDatasetV1,
} from '../packages/reflex/dist/index.js';

const USAGE = 'Usage: node scripts/check-reflex-dataset.mjs <tasks.json>';

function parseArgs(argv) {
  let help = false;
  let endOfOptions = false;
  const positional = [];
  for (const arg of argv) {
    if (!endOfOptions) {
      if (arg === '--') {
        endOfOptions = true;
        continue;
      }
      if (arg === '--help' || arg === '-h') {
        help = true;
        continue;
      }
      if (arg.startsWith('-')) {
        throw new Error(`Unknown option: ${arg}`);
      }
    }
    positional.push(arg);
  }
  if (help) {
    if (positional.length > 0) {
      throw new Error(`Unexpected argument: ${positional[0]}`);
    }
    return { help: true };
  }
  if (positional.length === 0 || positional[0].trim().length === 0) {
    throw new Error(USAGE);
  }
  if (positional.length > 1) {
    throw new Error(`Unexpected argument: ${positional[1]}`);
  }
  return { help: false, datasetPath: positional[0] };
}

const parsedArgs = parseArgs(process.argv.slice(2));
if (parsedArgs.help) {
  console.log(USAGE);
  process.exit(0);
}
const { datasetPath } = parsedArgs;
let parsed;
try {
  parsed = JSON.parse(await fs.readFile(datasetPath, 'utf8'));
} catch (error) {
  if (error?.code === 'ENOENT')
    throw new Error(
      `Benchmark dataset file not found: ${datasetPath}. Supply a real frozen task dataset JSON file.`,
      { cause: error }
    );
  throw error;
}
const tasks = Array.isArray(parsed) ? parsed : parsed?.tasks;
if (!Array.isArray(parsed)) validateReflexBenchmarkDatasetEnvelopeV1(parsed);
const plan = assignReflexBenchmarkSplitsV1(tasks);
validateReflexBenchmarkDatasetV1(plan);
const datasetKind = Array.isArray(parsed) ? null : (parsed?.kind ?? null);
console.log(
  JSON.stringify(
    {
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
    },
    null,
    2
  )
);
