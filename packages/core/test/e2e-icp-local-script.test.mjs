import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const SCRIPT = path.resolve(
  import.meta.dirname,
  '../../../scripts/e2e-icp-local.sh'
);

test('e2e-icp-local.sh has valid bash syntax and initializes DFX_RUN_BIN before trap', () => {
  const check = spawnSync('bash', ['-n', SCRIPT], { encoding: 'utf8' });
  assert.equal(check.status, 0, check.stderr);
  const src = readFileSync(SCRIPT, 'utf8');
  const initIdx = src.indexOf('DFX_RUN_BIN="$DFX_BIN"');
  const trapIdx = src.indexOf('trap cleanup EXIT');
  assert.ok(initIdx > 0 && trapIdx > initIdx);
});
