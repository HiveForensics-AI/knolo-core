import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const SCRIPT = path.resolve(
  import.meta.dirname,
  '../../../scripts/smoke-v6-rc.sh'
);

test('smoke-v6-rc.sh has valid bash syntax and installs EXIT cleanup trap', () => {
  const check = spawnSync('bash', ['-n', SCRIPT], { encoding: 'utf8' });
  assert.equal(check.status, 0, check.stderr);
  const src = readFileSync(SCRIPT, 'utf8');
  assert.match(src, /trap cleanup EXIT/);
  assert.match(src, /rm -rf "\$work"/);
});
