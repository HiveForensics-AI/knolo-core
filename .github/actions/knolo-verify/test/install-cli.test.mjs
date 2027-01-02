import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const scriptPath = path.resolve(here, '../install-cli.mjs');

test('install-cli rejects ranges, tags, shell chars, and overly long versions', () => {
  for (const bad of ['', 'latest', '^6.2.0', '6.2.0;id', `1.0.0-${'a'.repeat(70)}`]) {
    const res = spawnSync(process.execPath, [scriptPath], {
      encoding: 'utf8',
      env: { ...process.env, KNOLO_CLI_VERSION: bad },
    });
    assert.equal(res.status, 1, `expected failure for ${bad}`);
    assert.match(res.stderr, /cli-version must be an exact version/);
  }
});
