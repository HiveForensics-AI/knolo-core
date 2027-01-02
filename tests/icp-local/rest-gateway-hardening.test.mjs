import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const scriptPath = path.join(here, 'rest-gateway.mjs');

test('rest-gateway rejects invalid KNOLO_REST_PORT before binding', () => {
  for (const badPort of ['0', '65536', '8787abc', '-1']) {
    const res = spawnSync(process.execPath, [scriptPath], {
      encoding: 'utf8',
      env: { ...process.env, KNOLO_REST_PORT: badPort },
    });
    assert.equal(res.status, 1, `expected failure for port ${badPort}`);
    assert.match(res.stderr, /KNOLO_REST_PORT must be an integer/);
  }
});
