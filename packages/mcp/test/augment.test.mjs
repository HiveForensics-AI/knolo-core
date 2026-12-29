import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const exampleDir = path.join(repoRoot, 'examples/augment');

test('the Augment Code example uses a pinned absolute stdio config', async () => {
  const pkg = JSON.parse(
    await readFile(path.join(repoRoot, 'packages/mcp/package.json'), 'utf8')
  );
  const raw = await readFile(path.join(exampleDir, 'settings.json'), 'utf8');
  assert.equal(raw.includes('http'), false);
  assert.equal(raw.includes('url'), false);
  const parsed = JSON.parse(raw);
  const server = parsed?.mcpServers?.knolo;
  assert.equal(server?.type, 'stdio');
  assert.equal(server?.command, 'npx');
  assert.deepEqual(server?.args, [
    '-y',
    `@knolo/mcp@${pkg.version}`,
    '--config',
    '/absolute/knolo-mcp.json',
  ]);
  const readme = await readFile(path.join(exampleDir, 'README.md'), 'utf8');
  assert.match(readme, /~\/\.augment\/settings\.json/);
  assert.match(readme, /auggie --mcp-config/);
  const doc = await readFile(
    path.join(repoRoot, 'docs/integrations/augment.md'),
    'utf8'
  );
  assert.match(doc, /examples\/augment\/settings\.json/);
});

test('the Augment Code smoke test verifies search, get, verify, receipts, and fail-closed pins', async () => {
  const { stdout } = await execFileAsync(
    process.execPath,
    [path.join(exampleDir, 'smoke.mjs')],
    { cwd: repoRoot, encoding: 'utf8', timeout: 30000 }
  );
  const summary = JSON.parse(stdout);
  assert.equal(summary.ok, true);
  assert.equal(summary.host, 'augment');
  assert.equal(summary.verified, true);
  assert.equal(summary.missingConfigFailedClosed, true);
  assert.equal(summary.tamperedPinFailedClosed, true);
  assert.ok(summary.receiptsWritten >= 1);
  assert.deepEqual(summary.tools, [
    'knolo_get',
    'knolo_search',
    'knolo_status',
    'knolo_verify',
  ]);
});
