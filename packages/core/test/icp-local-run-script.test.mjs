import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const SCRIPT = path.resolve(
  import.meta.dirname,
  '../../../tests/icp-local/run-local.sh'
);

test('tests/icp-local/run-local.sh has valid bash syntax and validates KNOLO_REST_PORT', () => {
  const src = readFileSync(SCRIPT, 'utf8');
  assert.match(src, /KNOLO_REST_PORT must be an integer between 1 and 65535/);
  if (process.platform !== 'win32') {
    const check = spawnSync('bash', ['-n', SCRIPT], { encoding: 'utf8' });
    assert.equal(check.status, 0, check.stderr);
    const bad = spawnSync('bash', [SCRIPT], {
      env: { ...process.env, KNOLO_REST_PORT: '99999' },
      encoding: 'utf8',
    });
    assert.notEqual(bad.status, 0);
    assert.match(bad.stderr, /between 1 and 65535/);
  }
});
