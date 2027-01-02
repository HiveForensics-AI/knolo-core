import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const SCRIPT = path.resolve(
  import.meta.dirname,
  '../../../scripts/run-node-tests.mjs'
);

test('run-node-tests fails cleanly on empty argument and directories with no test files', () => {
  const emptyArg = spawnSync(process.execPath, [SCRIPT, ''], {
    encoding: 'utf8',
  });
  assert.notEqual(emptyArg.status, 0);
  assert.match(emptyArg.stderr, /non-empty path/);

  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-empty-tests-'));
  try {
    const emptyDir = spawnSync(process.execPath, [SCRIPT, dir], {
      encoding: 'utf8',
    });
    assert.notEqual(emptyDir.status, 0);
    assert.match(emptyDir.stderr, /No \*\.test\.mjs files/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
