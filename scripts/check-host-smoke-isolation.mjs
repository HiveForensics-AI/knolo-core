// After building core and MCP and installing the host's dependencies, run e.g.
// node scripts/check-host-smoke-isolation.mjs python examples/agno/smoke.py
// node scripts/check-host-smoke-isolation.mjs node --experimental-strip-types examples/google_adk_js/smoke.ts
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const [command, ...args] = process.argv.slice(2);
if (!command) throw new Error('Pass a host smoke command and its arguments.');

const dir = mkdtempSync(path.join(tmpdir(), 'knolo-host-'));
try {
  const config = execFileSync(
    process.execPath,
    ['examples/google_adk_python/prepare-fixture.mjs', dir],
    { cwd: root, encoding: 'utf8' }
  ).trim();
  const siblings = ['not-a-directory', 'knolo-mcp-blocked.json'];
  for (const name of siblings) writeFileSync(path.join(dir, name), 'keep me');
  const original = readFileSync(config, 'utf8');

  execFileSync(command, args, {
    cwd: root,
    stdio: 'inherit',
    env: {
      ...process.env,
      KNOLO_MCP_CONFIG: config,
      KNOLO_MCP_COMMAND: process.execPath,
      KNOLO_MCP_ARGS: JSON.stringify([
        path.join(root, 'packages/mcp/bin/knolo-mcp.mjs'),
      ]),
    },
  });

  assert.equal(readFileSync(config, 'utf8'), original);
  for (const name of siblings) {
    assert.equal(readFileSync(path.join(dir, name), 'utf8'), 'keep me', name);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
