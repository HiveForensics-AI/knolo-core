import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../prepare-fixture.mjs'
);

test('prepare-fixture handles --help without creating directories and rejects unknown flags, blank paths, and extra args', () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-prepare-fixture-test-'));
  try {
    // 1. --help must print usage, exit 0, and NOT create a "--help" directory
    const helpRes = spawnSync(process.execPath, [SCRIPT, '--help'], {
      cwd,
      encoding: 'utf8',
    });
    assert.equal(helpRes.status, 0, helpRes.stderr);
    assert.match(helpRes.stdout, /Usage:/);
    assert.equal(existsSync(path.join(cwd, '--help')), false);

    // 2. Unknown flag must fail closed and NOT create a directory named "--bad"
    const flagRes = spawnSync(process.execPath, [SCRIPT, '--bad'], {
      cwd,
      encoding: 'utf8',
    });
    assert.notEqual(flagRes.status, 0);
    assert.match(flagRes.stderr, /Unknown option/i);
    assert.equal(existsSync(path.join(cwd, '--bad')), false);

    // 3. Whitespace-only path must be rejected
    const blankRes = spawnSync(process.execPath, [SCRIPT, '   '], {
      cwd,
      encoding: 'utf8',
    });
    assert.notEqual(blankRes.status, 0);
    assert.match(blankRes.stderr, /non-empty path/i);

    // 4. Extra positional arguments must be rejected
    const extraRes = spawnSync(
      process.execPath,
      [SCRIPT, path.join(cwd, 'a'), path.join(cwd, 'b')],
      { cwd, encoding: 'utf8' }
    );
    assert.notEqual(extraRes.status, 0);
    assert.match(extraRes.stderr, /Usage:/);
    assert.equal(existsSync(path.join(cwd, 'a')), false);

    // 5. Explicit valid destination directory still generates fixture cleanly
    const dest = path.join(cwd, 'out');
    const okRes = spawnSync(process.execPath, [SCRIPT, dest], {
      cwd,
      encoding: 'utf8',
    });
    assert.equal(okRes.status, 0, okRes.stderr);
    const configPath = okRes.stdout.trim();
    assert.equal(configPath, path.join(dest, 'knolo-mcp.json'));
    const cfg = JSON.parse(readFileSync(configPath, 'utf8'));
    assert.equal(cfg.mounts[0].id, 'support-policy');
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
