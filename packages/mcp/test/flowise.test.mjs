import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const exampleDir = path.join(repoRoot, 'examples/flowise');
const toolNames = ['knolo_get', 'knolo_search', 'knolo_status', 'knolo_verify'];

test('the Flowise example pins the published stdio server', async () => {
  const pkg = JSON.parse(
    await readFile(path.join(repoRoot, 'packages/mcp/package.json'), 'utf8')
  );
  const text = await readFile(path.join(exampleDir, 'custom-mcp.json'), 'utf8');
  const server = JSON.parse(text);
  assert.equal(server.command, 'npx');
  assert.deepEqual(server.args, [
    '-y',
    `@knolo/mcp@${pkg.version}`,
    '--config',
    '/absolute/knolo-mcp.json',
  ]);
  assert.equal(path.isAbsolute(server.args[3]), true);
  for (const banned of ['http', 'url', 'port']) {
    assert.equal(text.includes(banned), false, banned);
  }
  const index = await readFile(path.join(repoRoot, 'docs/README.md'), 'utf8');
  assert.match(index, /integrations\/flowise\.md/);
  const readme = await readFile(
    path.join(repoRoot, 'packages/mcp/README.md'),
    'utf8'
  );
  assert.match(readme, /docs\/integrations\/flowise\.md/);
  const doc = await readFile(
    path.join(repoRoot, 'docs/integrations/flowise.md'),
    'utf8'
  );
  assert.match(doc, /examples\/flowise\/README\.md/);
  assert.match(doc, /stdio/);
  const note = await readFile(path.join(exampleDir, 'README.md'), 'utf8');
  assert.match(note, /custom-mcp\.json/);
  assert.match(note, /examples\/flowise\/smoke\.mjs/);
  assert.match(note, /Flowise container needs Node inside the image/);
});

test('the Flowise smoke lists the four read-only tools and runs one search', async () => {
  const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
  const { stdout } = await run(
    process.execPath,
    [path.join(exampleDir, 'smoke.mjs')],
    {
      cwd: repoRoot,
      env: {
        ...process.env,
        KNOLO_MCP_CONFIG: '',
        KNOLO_MCP_COMMAND: process.execPath,
        KNOLO_MCP_ARGS: JSON.stringify([bin]),
      },
      timeout: 120000,
      maxBuffer: 1024 * 1024,
    }
  );
  const lines = stdout.trim().split('\n');
  const summary = JSON.parse(lines[lines.length - 1]);
  assert.deepEqual(summary.tools, toolNames);
  assert.equal(summary.modelCalled, false);
  assert.match(summary.excerpt, /Annual enterprise refunds/);
  assert.match(summary.receiptId, /^qr_/);
});
