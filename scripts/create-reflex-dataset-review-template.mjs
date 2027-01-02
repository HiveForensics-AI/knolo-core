import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { canonicalCbor, digestDomain } from '@knolo/core';
import {
  assignReflexBenchmarkSplitsV1,
  validateReflexBenchmarkDatasetEnvelopeV1,
} from '../packages/reflex/dist/index.js';

const MAX_INPUT_BYTES = 32 * 1024 * 1024;
const inputPath = process.argv[2] ?? '/tmp/knolo-clinc-oos-500.json';
const outputPath = process.argv[3] ?? '/tmp/knolo-reflex-dataset-review.json';
if (inputPath.includes('\0') || outputPath.includes('\0'))
  throw new Error('Input and output paths must not contain NUL bytes.');
const inputStat = await fs.stat(inputPath);
if (!inputStat.isFile())
  throw new Error(`Dataset input path is not a regular file: ${inputPath}`);
if (inputStat.size > MAX_INPUT_BYTES)
  throw new Error(`Dataset input exceeds 32 MiB limit: ${inputPath}`);
const dataset = JSON.parse(await fs.readFile(inputPath, 'utf8'));
validateReflexBenchmarkDatasetEnvelopeV1(dataset);
const plan = assignReflexBenchmarkSplitsV1(dataset.tasks);
const review = {
  schema: 'knolo.reflex.benchmark-review/v1',
  sourceDataset: {
    taskDigest: plan.taskDigest,
    splitDigest: plan.splitDigest,
    taskType: dataset.taskType ?? 'support-response',
    source: dataset.source ?? null,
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
await writeFileAtomicallyNoSymlink(
  outputPath,
  `${JSON.stringify(review, null, 2)}\n`
);
console.log(
  `Created ${plan.tasks.length}-task review template at ${outputPath}`
);

async function assertNotSymlinkOrNonRegular(resolvedPath) {
  let stats;
  try {
    stats = await fs.lstat(resolvedPath);
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') {
      return;
    }
    throw error;
  }
  if (stats.isSymbolicLink()) {
    throw new Error(`Refusing to write through symbolic link: ${resolvedPath}`);
  }
  if (!stats.isFile()) {
    throw new Error(
      `Refusing to overwrite non-regular file at output path: ${resolvedPath}`
    );
  }
}

async function writeFileAtomicallyNoSymlink(outputPath, content) {
  if (
    typeof outputPath !== 'string' ||
    !outputPath.trim() ||
    outputPath.includes('\0')
  ) {
    throw new TypeError(
      'outputPath must be a non-empty string without NUL bytes.'
    );
  }
  const resolved = path.resolve(outputPath);
  await assertNotSymlinkOrNonRegular(resolved);

  const parentDir = path.dirname(resolved);
  const baseName = path.basename(resolved);
  const tempPath = path.join(
    parentDir,
    `.${baseName}.${process.pid}.${randomBytes(8).toString('hex')}.tmp`
  );

  try {
    await fs.writeFile(tempPath, content, { encoding: 'utf8', flag: 'wx' });
    await assertNotSymlinkOrNonRegular(resolved);
    await fs.rename(tempPath, resolved);
  } catch (error) {
    await fs.rm(tempPath, { force: true }).catch(() => {});
    throw error;
  }
}
