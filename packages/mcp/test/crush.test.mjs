import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const mcpPkg = JSON.parse(
  readFileSync(path.join(repoRoot, 'packages/mcp/package.json'), 'utf8')
);
const crushDir = path.join(repoRoot, 'examples/crush');

test('examples/crush/crush.json pins the current @knolo/mcp stdio configuration', () => {
  const cfg = JSON.parse(
    readFileSync(path.join(crushDir, 'crush.json'), 'utf8')
  );
  const server = cfg?.mcp?.knolo;
  assert.ok(server, 'mcp.knolo must be defined');
  assert.equal(server.type, 'stdio');
  assert.equal(server.command, 'npx');
  assert.ok(
    Array.isArray(server.args) &&
      server.args.includes(`@knolo/mcp@${mcpPkg.version}`),
    `expected @knolo/mcp@${mcpPkg.version} in crush.json args`
  );
  const flagIndex = server.args.indexOf('--config');
  assert.ok(flagIndex >= 0, 'crush.json must pass --config');
  assert.ok(
    path.posix.isAbsolute(server.args[flagIndex + 1]),
    'crush.json --config value must be an absolute path'
  );
});

test('examples/crush/smoke.mjs verifies stdio search, get, verify, and fail-closed tampered pin', () => {
  const stdout = execFileSync(
    process.execPath,
    [path.join(crushDir, 'smoke.mjs')],
    {
      cwd: repoRoot,
      encoding: 'utf8',
    }
  );
  const summary = JSON.parse(stdout);
  assert.equal(summary.ok, true);
  assert.equal(summary.host, 'crush');
  assert.equal(summary.verified, true);
  assert.equal(summary.missingConfigFailedClosed, true);
  assert.equal(summary.tamperedPinFailedClosed, true);
  assert.ok(summary.receiptsWritten >= 1);
  assert.ok(
    typeof summary.fetchedObjectId === 'string' &&
      summary.fetchedObjectId.length > 0
  );
});
