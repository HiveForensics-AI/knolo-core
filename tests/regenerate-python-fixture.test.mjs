import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const scriptPath = path.join(repoRoot, 'scripts/regenerate-python-fixture.mjs');
const fixturePath = path.join(
  repoRoot,
  'packages/core-python/tests/fixtures/simple.knolo'
);

test('regenerate-python-fixture rejects unknown flags and extra arguments without writing the fixture', () => {
  const beforeBytes = readFileSync(fixturePath);
  for (const badArgs of [
    ['--chek'],
    ['--unknown'],
    ['--check', '--extra'],
    ['--check', '--check'],
    ['extra'],
  ]) {
    assert.throws(
      () =>
        execFileSync(process.execPath, [scriptPath, ...badArgs], {
          cwd: repoRoot,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        }),
      /Usage: node scripts\/regenerate-python-fixture\.mjs \[--check\]/
    );
  }
  const afterBytes = readFileSync(fixturePath);
  assert.equal(Buffer.compare(beforeBytes, afterBytes), 0);
});

test('regenerate-python-fixture --check never overwrites the fixture', () => {
  const beforeBytes = readFileSync(fixturePath);
  const res = spawnSync(process.execPath, [scriptPath, '--check'], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  const combined = `${res.stdout ?? ''}${res.stderr ?? ''}`;
  assert.doesNotMatch(
    combined,
    /Usage: node scripts\/regenerate-python-fixture/
  );
  assert.doesNotMatch(combined, /Wrote /);
  const afterBytes = readFileSync(fixturePath);
  assert.equal(Buffer.compare(beforeBytes, afterBytes), 0);
});
