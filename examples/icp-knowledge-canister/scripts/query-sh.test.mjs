import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';

const SCRIPT = path.resolve(import.meta.dirname, 'query.sh');

test('query.sh rejects trailing-garbage and >uint32 TOP_K before invoking dfx', () => {
  for (const badTopK of ['5abc', '0', '-1', '4294967296', '1.5']) {
    const res = spawnSync('bash', [SCRIPT, 'alpha'], {
      env: { ...process.env, TOP_K: badTopK, DFX_BIN: '/nonexistent/dfx' },
      encoding: 'utf8',
    });
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /positive uint32 integer/);
  }
});
