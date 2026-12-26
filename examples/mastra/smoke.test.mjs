import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';

const SCRIPT = path.resolve(import.meta.dirname, 'smoke.mjs');

test('mastra smoke.mjs rejects blank or relative KNOLO_MCP_CONFIG', () => {
  for (const val of ['', '   ', 'relative/knolo-mcp.json']) {
    const res = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, KNOLO_MCP_CONFIG: val },
      encoding: 'utf8',
    });
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /absolute knolo-mcp\.json path/);
  }
});
