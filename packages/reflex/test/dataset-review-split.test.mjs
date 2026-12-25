import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);

function runScript(name, ...args) {
  return spawnSync(
    process.execPath,
    [path.join(repoRoot, 'scripts', name), ...args],
    { cwd: repoRoot, encoding: 'utf8' }
  );
}

test('a reviewed dataset passes the production dataset check', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'reflex-review-'));
  try {
    const seedPath = path.join(dir, 'seed.json');
    const reviewPath = path.join(dir, 'review.json');
    const productionPath = path.join(dir, 'production.json');
    const labels = ['card_arrival', 'lost_card', 'pin_blocked'];
    await writeFile(
      seedPath,
      JSON.stringify({
        schema: 'knolo.reflex.benchmark-dataset/v1',
        kind: 'public-seed',
        taskType: 'intent-classification',
        source: { name: 'review-fixture' },
        tasks: Array.from({ length: 500 }, (_, index) => {
          const label = labels[index % labels.length];
          return {
            id: `task-${String(index + 1).padStart(3, '0')}`,
            family: label,
            query: `${label.replace('_', ' ')} question ${index + 1}`,
            expectedIntent: label,
          };
        }),
      })
    );

    const template = runScript(
      'create-reflex-dataset-review-template.mjs',
      seedPath,
      reviewPath
    );
    assert.equal(template.status, 0, template.stderr);
    const review = JSON.parse(await readFile(reviewPath, 'utf8'));
    review.reviewer = { id: 'reviewer', revision: 'r1', owner: 'knolo' };
    for (const task of review.tasks) {
      task.approved = true;
      task.approvedExpectedIntent = task.proposedExpectedIntent;
      task.policyDecision = 'allow';
    }
    await writeFile(reviewPath, JSON.stringify(review));

    const apply = runScript(
      'apply-reflex-dataset-review.mjs',
      seedPath,
      reviewPath,
      productionPath
    );
    assert.equal(apply.status, 0, apply.stderr);

    const check = runScript('check-reflex-dataset.mjs', productionPath);
    assert.equal(check.status, 0, check.stderr);
    const report = JSON.parse(check.stdout);
    assert.equal(report.status, 'eligible');
    assert.deepEqual(report.counts, {
      calibration: 300,
      development: 100,
      test: 100,
    });
    const production = JSON.parse(await readFile(productionPath, 'utf8'));
    assert.equal(production.tasks.length, 500);
    assert.ok(production.tasks.every((task) => !('split' in task)));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
