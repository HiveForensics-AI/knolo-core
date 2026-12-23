import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const scriptPath = path.join(
  repoRoot,
  'scripts/generate-reflex-test-dataset.mjs'
);

function runScript(args, cwd = repoRoot) {
  return execFileSync(process.execPath, [scriptPath, ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

test('generate-reflex-test-dataset rejects unknown flags and extra args without writing files', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-gen-reflex-'));
  try {
    assert.throws(
      () => runScript(['--help'], dir),
      /Usage: node scripts\/generate-reflex-test-dataset\.mjs \[output\.json\]/
    );
    assert.equal(existsSync(path.join(dir, '--help')), false);

    const outPath = path.join(dir, 'tasks.json');
    assert.throws(
      () => runScript([outPath, 'extra'], dir),
      /Usage: node scripts\/generate-reflex-test-dataset\.mjs \[output\.json\]/
    );
    assert.equal(existsSync(outPath), false);

    assert.match(
      runScript([outPath], dir),
      /Generated 500 synthetic benchmark tasks/
    );
    const written = JSON.parse(readFileSync(outPath, 'utf8'));
    assert.equal(written.tasks.length, 500);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('buildSyntheticReflexTasks rejects empty or non-array source tasks', async () => {
  const { buildSyntheticReflexTasks } =
    await import('../../../scripts/generate-reflex-test-dataset.mjs');
  for (const bad of [[], null, {}, 'not-an-array']) {
    assert.throws(() => buildSyntheticReflexTasks(bad), /non-empty array/i);
  }
});
