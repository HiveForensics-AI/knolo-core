import fs from 'node:fs/promises';
import { canonicalCbor, digestDomain } from '@knolo/core';
import {
  assignReflexBenchmarkSplitsV1,
  validateReflexBenchmarkDatasetEnvelopeV1,
} from '../packages/reflex/dist/index.js';

const inputPath = process.argv[2];
const reviewPath = process.argv[3];
const outputPath = process.argv[4] ?? './tasks-production.json';
if (!inputPath || !reviewPath || process.argv.length > 5)
  throw new Error(
    'Usage: node scripts/apply-reflex-dataset-review.mjs <dataset.json> <review.json> [output.json]'
  );
const dataset = JSON.parse(await fs.readFile(inputPath, 'utf8'));
const review = JSON.parse(await fs.readFile(reviewPath, 'utf8'));
validateReflexBenchmarkDatasetEnvelopeV1(dataset);
if (!isRecord(review) || review.schema !== 'knolo.reflex.benchmark-review/v1')
  throw new Error('Invalid Reflex benchmark review schema.');
if (!isRecord(review.reviewer))
  throw new Error('A reviewer identity is required before applying review.');
const reviewer = {};
for (const field of ['id', 'revision', 'owner']) {
  if (
    !Object.hasOwn(review.reviewer, field) ||
    typeof review.reviewer[field] !== 'string' ||
    !review.reviewer[field].trim()
  )
    throw new Error(`Reviewer requires a non-empty ${field}.`);
  reviewer[field] = review.reviewer[field].trim();
}
const plan = assignReflexBenchmarkSplitsV1(dataset.tasks);
const taskType = dataset.taskType ?? 'support-response';
if (
  !isRecord(review.sourceDataset) ||
  review.sourceDataset.taskDigest !== plan.taskDigest ||
  review.sourceDataset.splitDigest !== plan.splitDigest ||
  review.sourceDataset.taskType !== taskType
)
  throw new Error('Review does not match the current frozen dataset digests.');
if (!Array.isArray(review.tasks) || review.tasks.length !== plan.tasks.length)
  throw new Error('Review task count does not match the frozen dataset.');
const reviewedById = new Map();
for (const task of review.tasks) {
  if (
    !isRecord(task) ||
    !Object.hasOwn(task, 'id') ||
    typeof task.id !== 'string' ||
    !task.id.trim()
  )
    throw new Error(
      'Invalid review task entry: expected object with non-empty id.'
    );
  if (reviewedById.has(task.id))
    throw new Error(`Duplicate review entry for task ${task.id}.`);
  reviewedById.set(task.id, task);
}
const tasks = plan.tasks.map((task) => {
  const reviewed = reviewedById.get(task.id);
  if (!reviewed) throw new Error(`Review is missing task ${task.id}.`);
  const expectedDigest = digestDomain(
    'reflex-benchmark-review-task',
    canonicalCbor({ id: task.id, family: task.family, query: task.query })
  );
  if (reviewed.taskDigest !== expectedDigest)
    throw new Error(`Review digest mismatch for task ${task.id}.`);
  if (reviewed.approved !== true)
    throw new Error(`Task ${task.id} is not approved.`);
  if (
    taskType === 'intent-classification' &&
    (typeof reviewed.approvedExpectedIntent !== 'string' ||
      !reviewed.approvedExpectedIntent.trim())
  )
    throw new Error(`Task ${task.id} requires an approved expected intent.`);
  if (!['allow', 'abstain', 'reject'].includes(reviewed.policyDecision))
    throw new Error(`Task ${task.id} requires a policy decision.`);
  return {
    ...task,
    ...(taskType === 'intent-classification'
      ? { expectedIntent: reviewed.approvedExpectedIntent.trim() }
      : {}),
    expectation: {
      mode:
        reviewed.policyDecision === 'abstain'
          ? 'abstain'
          : reviewed.policyDecision === 'reject'
            ? 'clarify'
            : 'answer',
    },
  };
});
const sourceName =
  isRecord(dataset.source) &&
  typeof dataset.source.name === 'string' &&
  dataset.source.name.trim()
    ? dataset.source.name.trim()
    : 'reviewed-dataset';
const output = {
  schema: 'knolo.reflex.benchmark-dataset/v1',
  kind: 'production',
  taskType,
  description: 'Knolo-reviewed benchmark dataset derived from a public seed.',
  source: {
    id: `knolo-reflex-${sourceName}`,
    revision: reviewer.revision,
    owner: reviewer.owner,
    derivedFrom: dataset.source ?? null,
    sourceTaskDigest: plan.taskDigest,
    reviewSchema: review.schema,
    reviewerId: reviewer.id,
  },
  tasks,
};
await fs.writeFile(
  outputPath,
  `${JSON.stringify(output, null, 2)}
`
);
console.log(
  `Applied review and created ${tasks.length}-task production dataset at ${outputPath}`
);

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
