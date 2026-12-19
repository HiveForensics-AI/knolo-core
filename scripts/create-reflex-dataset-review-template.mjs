import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { canonicalCbor, digestDomain } from '@knolo/core';
import {
  assignReflexBenchmarkSplitsV1,
  validateReflexBenchmarkDatasetEnvelopeV1,
} from '../packages/reflex/dist/index.js';

const USAGE =
  'Usage: node scripts/create-reflex-dataset-review-template.mjs [input.json] [output.json]';

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function resolveReviewTemplatePaths(argv = process.argv.slice(2)) {
  if (
    argv.length > 2 ||
    argv.some((arg) => typeof arg !== 'string' || !arg || arg.startsWith('-'))
  ) {
    throw new Error(USAGE);
  }
  return {
    inputPath: argv[0] ?? path.join(os.tmpdir(), 'knolo-clinc-oos-500.json'),
    outputPath:
      argv[1] ?? path.join(os.tmpdir(), 'knolo-reflex-dataset-review.json'),
  };
}

async function main() {
  const { inputPath, outputPath } = resolveReviewTemplatePaths(
    process.argv.slice(2)
  );
  const dataset = JSON.parse(await fs.readFile(inputPath, 'utf8'));
  if (!isPlainObject(dataset)) {
    throw new Error('Dataset file must contain a JSON object.');
  }
  validateReflexBenchmarkDatasetEnvelopeV1(dataset);
  const plan = assignReflexBenchmarkSplitsV1(dataset.tasks);
  const review = {
    schema: 'knolo.reflex.benchmark-review/v1',
    sourceDataset: {
      taskDigest: plan.taskDigest,
      splitDigest: plan.splitDigest,
      taskType: Object.hasOwn(dataset, 'taskType')
        ? (dataset.taskType ?? 'support-response')
        : 'support-response',
      source: Object.hasOwn(dataset, 'source')
        ? (dataset.source ?? null)
        : null,
    },
    reviewer: null,
    tasks: plan.tasks.map((task) => ({
      id: task.id,
      taskDigest: digestDomain(
        'reflex-benchmark-review-task',
        canonicalCbor({ id: task.id, family: task.family, query: task.query })
      ),
      proposedExpectedIntent: task.expectedIntent ?? null,
      approvedExpectedIntent: null,
      policyDecision: null,
      approved: false,
      notes: '',
    })),
  };
  await fs.writeFile(outputPath, `${JSON.stringify(review, null, 2)}\n`);
  console.log(
    `Created ${plan.tasks.length}-task review template at ${outputPath}`
  );
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  await main();
}
