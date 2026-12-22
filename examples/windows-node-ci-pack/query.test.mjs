import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';

const SCRIPT = path.resolve(import.meta.dirname, 'query.mjs');

test('windows-node-ci-pack query.mjs rejects missing or relative KNOLO_MCP_CONFIG', () => {
  const missing = spawnSync(process.execPath, [SCRIPT], {
    env: { ...process.env, KNOLO_MCP_CONFIG: '' },
    encoding: 'utf8',
  });
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /existing absolute/);

  const relative = spawnSync(process.execPath, [SCRIPT], {
    env: { ...process.env, KNOLO_MCP_CONFIG: 'relative/config.json' },
    encoding: 'utf8',
  });
  assert.notEqual(relative.status, 0);
  assert.match(relative.stderr, /existing absolute/);
});
