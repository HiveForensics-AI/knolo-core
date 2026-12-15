import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);
const scriptPath = path.join(repoRoot, 'scripts/check-reflex-dataset.mjs');

function runScript(args) {
  try {
    const stdout = execFileSync(process.execPath, [scriptPath, ...args], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { status: 0, stdout, stderr: '' };
  } catch (error) {
    return {
      status: error.status ?? 1,
      stdout: String(error.stdout ?? ''),
      stderr: String(error.stderr ?? ''),
    };
  }
}

test('check-reflex-dataset validates CLI flags, extra positional args, blank paths, and --help', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'reflex-ds-cli-'));
  try {
    // Generate a minimal valid synthetic dataset fixture.
    const tasks = Array.from({ length: 10 }, (_, i) => ({
      id: `task-${i}`,
      family: `fam-${i % 2}`,
      query: `query ${i}`,
    }));
    const validPath = path.join(dir, 'tasks.json');
    writeFileSync(
      validPath,
      JSON.stringify({
        schema: 'knolo.reflex.benchmark-dataset/v1',
        kind: 'synthetic-test',
        tasks,
      })
    );

    // --help / -h alone prints usage and exits 0.
    const helpRes = runScript(['--help']);
    assert.equal(helpRes.status, 0);
    assert.match(
      helpRes.stdout,
      /Usage: node scripts\/check-reflex-dataset\.mjs/
    );

    // Extra positional argument must fail closed instead of being silently ignored.
    const extraRes = runScript([validPath, 'extra.json']);
    assert.notEqual(extraRes.status, 0);
    assert.match(extraRes.stderr, /Unexpected argument: extra\.json/);

    // Unknown flag after valid path must fail closed instead of exiting 0.
    const flagAfter = runScript([validPath, '--strict']);
    assert.notEqual(flagAfter.status, 0);
    assert.match(flagAfter.stderr, /Unknown option: --strict/);

    // Unknown flag before path must report Unknown option rather than file-not-found.
    const flagBefore = runScript(['--bogus']);
    assert.notEqual(flagBefore.status, 0);
    assert.match(flagBefore.stderr, /Unknown option: --bogus/);

    // --help combined with extra arguments must fail closed.
    const helpExtra = runScript(['--help', '--bogus']);
    assert.notEqual(helpExtra.status, 0);

    // Whitespace-only path must report usage error.
    const blankRes = runScript(['   ']);
    assert.notEqual(blankRes.status, 0);
    assert.match(blankRes.stderr, /Usage:/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
