import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { canonicalCbor, digestDomain } from '@knolo/core';
import { assignReflexBenchmarkSplitsV1 } from '../dist/index.js';

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);
const SCRIPT = path.join(ROOT, 'scripts/apply-reflex-dataset-review.mjs');

function makeFixture(dir) {
  const sourceTasks = JSON.parse(
    readFileSync(
      path.join(ROOT, 'packages/reflex/fixtures/tasks-expanded.json'),
      'utf8'
    )
  );
  const tasks = Array.from({ length: 500 }, (_, index) => {
    const src = sourceTasks[index % sourceTasks.length];
    const seq = String(index + 1).padStart(3, '0');
    return {
      ...src,
      id: `review-case-${seq}`,
      query: `${src.query} [${seq}]`,
    };
  });
  const dataset = {
    schema: 'knolo.reflex.benchmark-dataset/v1',
    kind: 'public-seed',
    taskType: 'support-response',
    description: 'Fixture seed dataset for review script validation.',
    source: { name: '  ' },
    tasks,
  };
  const plan = assignReflexBenchmarkSplitsV1(dataset.tasks);
  const review = {
    schema: 'knolo.reflex.benchmark-review/v1',
    sourceDataset: {
      taskDigest: plan.taskDigest,
      splitDigest: plan.splitDigest,
      taskType: 'support-response',
    },
    reviewer: { id: '  reviewer-1  ', revision: '  r1  ', owner: '  team-a  ' },
    tasks: plan.tasks.map((task) => ({
      id: task.id,
      taskDigest: digestDomain(
        'reflex-benchmark-review-task',
        canonicalCbor({ id: task.id, family: task.family, query: task.query })
      ),
      approved: true,
      policyDecision: 'allow',
    })),
  };
  const datasetPath = path.join(dir, 'dataset.json');
  const reviewPath = path.join(dir, 'review.json');
  const outPath = path.join(dir, 'out.json');
  writeFileSync(datasetPath, JSON.stringify(dataset), 'utf8');
  writeFileSync(reviewPath, JSON.stringify(review), 'utf8');
  return { datasetPath, reviewPath, outPath, dataset, review };
}

test('apply-reflex-dataset-review rejects null review, malformed/duplicate tasks, extra args, and trims metadata', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-apply-review-'));
  try {
    const { datasetPath, reviewPath, outPath, review } = makeFixture(dir);

    // 1. Null review JSON should report schema validation error, not raw TypeError
    const nullReviewPath = path.join(dir, 'null-review.json');
    writeFileSync(nullReviewPath, 'null', 'utf8');
    const nullRes = spawnSync(
      process.execPath,
      [SCRIPT, datasetPath, nullReviewPath, outPath],
      {
        encoding: 'utf8',
      }
    );
    assert.notEqual(nullRes.status, 0);
    assert.match(nullRes.stderr, /Invalid Reflex benchmark review schema/);
    assert.doesNotMatch(nullRes.stderr, /TypeError/);

    // 2. Non-object task entry should report task validation error, not raw TypeError
    const badTaskPath = path.join(dir, 'bad-task-review.json');
    const badTaskReview = {
      ...review,
      tasks: [null, ...review.tasks.slice(1)],
    };
    writeFileSync(badTaskPath, JSON.stringify(badTaskReview), 'utf8');
    const badTaskRes = spawnSync(
      process.execPath,
      [SCRIPT, datasetPath, badTaskPath, outPath],
      {
        encoding: 'utf8',
      }
    );
    assert.notEqual(badTaskRes.status, 0);
    assert.match(badTaskRes.stderr, /review task entry/i);
    assert.doesNotMatch(badTaskRes.stderr, /TypeError/);

    // 3. Duplicate task IDs must fail explicitly as duplicate rather than silently overwriting
    const dupTaskPath = path.join(dir, 'dup-task-review.json');
    const dupTaskReview = {
      ...review,
      tasks: [review.tasks[0], review.tasks[0], ...review.tasks.slice(2)],
    };
    writeFileSync(dupTaskPath, JSON.stringify(dupTaskReview), 'utf8');
    const dupRes = spawnSync(
      process.execPath,
      [SCRIPT, datasetPath, dupTaskPath, outPath],
      {
        encoding: 'utf8',
      }
    );
    assert.notEqual(dupRes.status, 0);
    assert.match(dupRes.stderr, /Duplicate review entry/i);

    // 4. Extra unexpected CLI argument must be rejected
    const extraArgRes = spawnSync(
      process.execPath,
      [SCRIPT, datasetPath, reviewPath, outPath, 'unexpected-extra'],
      { encoding: 'utf8' }
    );
    assert.notEqual(extraArgRes.status, 0);
    assert.match(extraArgRes.stderr, /Usage:/);

    // 5. Valid review trims reviewer fields and falls back on blank source.name
    const okRes = spawnSync(
      process.execPath,
      [SCRIPT, datasetPath, reviewPath, outPath],
      {
        encoding: 'utf8',
      }
    );
    assert.equal(okRes.status, 0, okRes.stderr);
    const output = JSON.parse(readFileSync(outPath, 'utf8'));
    assert.equal(output.source.id, 'knolo-reflex-reviewed-dataset');
    assert.equal(output.source.reviewerId, 'reviewer-1');
    assert.equal(output.source.revision, 'r1');
    assert.equal(output.source.owner, 'team-a');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
