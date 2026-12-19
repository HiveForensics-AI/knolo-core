import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const scriptPath = path.join(
  repoRoot,
  'scripts/create-reflex-dataset-review-template.mjs'
);

function makeEnvelope() {
  return {
    schema: 'knolo.reflex.benchmark-dataset/v1',
    kind: 'synthetic-test',
    taskType: 'intent-classification',
    source: { name: 'fixture-ds' },
    tasks: Array.from({ length: 10 }, (_, idx) => ({
      id: `t-${idx + 1}`,
      family: `fam-${idx % 5}`,
      query: `query ${idx + 1}`,
      expectedIntent: `fam-${idx % 5}`,
    })),
  };
}

function runScript(args) {
  return execFileSync(process.execPath, [scriptPath, ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

test('create-reflex-dataset-review-template rejects unknown flags, extra args, and non-object JSON', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-review-tpl-'));
  try {
    const inputPath = path.join(dir, 'dataset.json');
    const outputPath = path.join(dir, 'review.json');
    writeFileSync(inputPath, JSON.stringify(makeEnvelope()), 'utf8');

    assert.match(runScript([inputPath, outputPath]), /Created 10-task review/);
    const written = JSON.parse(readFileSync(outputPath, 'utf8'));
    assert.equal(written.schema, 'knolo.reflex.benchmark-review/v1');
    assert.equal(written.tasks.length, 10);

    // Extra positional argument must be rejected
    assert.throws(
      () => runScript([inputPath, outputPath, 'extra']),
      /Usage: node scripts\/create-reflex-dataset-review-template\.mjs/
    );

    // Unknown flags must be rejected cleanly
    for (const badArgs of [['--unknown'], [inputPath, '--out']]) {
      assert.throws(
        () => runScript(badArgs),
        /Usage: node scripts\/create-reflex-dataset-review-template\.mjs/
      );
    }

    // Null JSON must fail cleanly with clear object validation message
    const nullPath = path.join(dir, 'null.json');
    writeFileSync(nullPath, 'null', 'utf8');
    assert.throws(
      () => runScript([nullPath, outputPath]),
      /Dataset file must contain a JSON object/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('resolveReviewTemplatePaths uses os.tmpdir() defaults instead of hardcoded /tmp', async () => {
  const { resolveReviewTemplatePaths } =
    await import('../../../scripts/create-reflex-dataset-review-template.mjs');
  const defaults = resolveReviewTemplatePaths([]);
  assert.equal(
    defaults.inputPath,
    path.join(os.tmpdir(), 'knolo-clinc-oos-500.json')
  );
  assert.equal(
    defaults.outputPath,
    path.join(os.tmpdir(), 'knolo-reflex-dataset-review.json')
  );
});
