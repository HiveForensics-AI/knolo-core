import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const SCRIPT = path.resolve(
  import.meta.dirname,
  '../templates/icp-knowledge-canister/scripts/query.sh'
);

test('CLI ICP template query.sh rejects invalid TOP_K before invoking knolo', () => {
  const src = readFileSync(SCRIPT, 'utf8');
  assert.match(src, /TOP_K must be a positive integer/);
  if (process.platform !== 'win32') {
    for (const bad of ['0', '-5', '5abc']) {
      const res = spawnSync('bash', [SCRIPT, 'alpha'], {
        env: { ...process.env, TOP_K: bad, KNOLO_BIN: '/nonexistent/knolo' },
        encoding: 'utf8',
      });
      assert.notEqual(res.status, 0);
      assert.match(res.stderr, /TOP_K must be a positive integer/);
    }
  }
});
