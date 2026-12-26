import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const exampleDir = path.join(repoRoot, 'examples/oterm');

test('the oterm example uses a valid absolute stdio config', async () => {
  const config = JSON.parse(
    await readFile(path.join(exampleDir, 'config.json'), 'utf8')
  );
  const server = config?.mcpServers?.knolo;
  assert.ok(server, 'config.json must define mcpServers.knolo');
  assert.equal(server.command, 'npx');
  assert.ok(
    Array.isArray(server.args) && server.args.includes('@knolo/mcp@0.2.6')
  );
  const configFlag = server.args.indexOf('--config');
  assert.ok(
    configFlag >= 0 && path.posix.isAbsolute(server.args[configFlag + 1])
  );
});

test('the oterm smoke lists the four read-only tools and enforces fail-closed checks', async () => {
  const { stdout } = await execFileAsync(
    process.execPath,
    [path.join(exampleDir, 'smoke.mjs')],
    { cwd: repoRoot }
  );
  const result = JSON.parse(stdout);
  assert.equal(result.ok, true);
  assert.equal(result.host, 'oterm');
  assert.deepEqual(result.tools, [
    'knolo_get',
    'knolo_search',
    'knolo_status',
    'knolo_verify',
  ]);
  assert.ok(result.maxQualifiedToolNameLength <= 64);
  assert.equal(result.receiptsWritten, 1);
  assert.match(result.receiptId, /^qr_[a-f0-9]{24}$/);
  assert.equal(result.missingConfigFailedClosed, true);
  assert.equal(result.badPinFailedClosed, true);
});
