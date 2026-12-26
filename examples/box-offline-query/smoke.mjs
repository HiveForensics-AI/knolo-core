import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(here, 'run.mjs');

// `run.mjs` is the example a person reads. Its checks are asserts, so a
// failure exits non-zero. This file only keeps it in the test suite, so a
// later change to the box or MCP surface cannot silently break it.
test('the offline query example runs end to end', () => {
  const result = spawnSync(process.execPath, [script], {
    encoding: 'utf8',
    timeout: 120_000,
  });
  assert.ifError(result.error);
  assert.equal(result.signal, null, `unexpected signal ${result.signal}`);
  assert.equal(result.status, 0, result.stderr || result.stdout);
});
