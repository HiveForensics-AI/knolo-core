import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { extractSearchPayload } from '../examples/windows-node-ci-pack/query.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const scriptPath = path.join(
  repoRoot,
  'examples/windows-node-ci-pack/query.mjs'
);

test('windows-node-ci-pack query fails fast when MCP server exits early instead of hanging 15s', () => {
  const missingConfig = path.join(
    os.tmpdir(),
    `knolo-missing-config-${Date.now()}.json`
  );
  const started = Date.now();
  const res = spawnSync(process.execPath, [scriptPath, 'PATHEXT shim'], {
    cwd: repoRoot,
    env: { ...process.env, KNOLO_MCP_CONFIG: missingConfig },
    encoding: 'utf8',
    timeout: 5000,
  });
  const elapsed = Date.now() - started;
  assert.equal(
    res.error?.code,
    undefined,
    `query.mjs hung instead of failing fast (${elapsed}ms): ${res.error?.message}`
  );
  assert.equal(res.status, 1);
  assert.match(res.stderr, /MCP server exited|exited before responding/i);
  assert.ok(elapsed < 4500, `Expected fast exit, took ${elapsed}ms`);
});

test('extractSearchPayload rejects empty or invalid JSON payloads cleanly', () => {
  assert.throws(
    () => extractSearchPayload({ content: [{ type: 'text', text: '' }] }),
    /Empty knolo_search response payload/
  );
  assert.throws(
    () =>
      extractSearchPayload({ content: [{ type: 'text', text: 'not-json' }] }),
    /Invalid JSON in knolo_search response/
  );
  assert.deepEqual(
    extractSearchPayload({ structuredContent: { hitCount: 1, hits: [] } }),
    { hitCount: 1, hits: [] }
  );
});
