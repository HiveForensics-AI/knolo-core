import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const exampleDir = path.join(repoRoot, 'examples/jan');

test('the Jan example uses an active stdio config pinned to @knolo/mcp', async () => {
  const pkg = JSON.parse(
    await readFile(path.join(repoRoot, 'packages/mcp/package.json'), 'utf8')
  );
  const rawConfig = await readFile(
    path.join(exampleDir, 'mcp_config.json'),
    'utf8'
  );
  assert.equal(rawConfig.includes('http'), false);
  assert.equal(rawConfig.includes('url'), false);
  assert.equal(rawConfig.includes('port'), false);
  assert.equal(rawConfig.includes('--allow-private'), false);

  const config = JSON.parse(rawConfig);
  const server = config?.mcpServers?.knolo;
  assert.equal(server?.command, 'npx');
  assert.equal(server?.active, true);
  assert.deepEqual(server?.env, {});
  assert.equal(
    Array.isArray(server?.args) &&
      server.args.includes(`@knolo/mcp@${pkg.version}`),
    true
  );
  const configIdx = server.args.indexOf('--config');
  assert.equal(configIdx >= 0, true);
  assert.equal(server.args[configIdx + 1], '/absolute/knolo-mcp.json');

  const escapedVersion = pkg.version.replaceAll('.', '\\.');
  const readme = await readFile(path.join(exampleDir, 'README.md'), 'utf8');
  assert.match(readme, new RegExp(`@knolo/mcp@${escapedVersion}`));
  assert.match(readme, /mcp_config\.json/);
  assert.match(readme, /jan cli mcp add/);

  const doc = await readFile(
    path.join(repoRoot, 'docs/integrations/jan.md'),
    'utf8'
  );
  assert.match(doc, new RegExp(`@knolo/mcp@${escapedVersion}`));
  assert.match(doc, /active: true/);
  assert.match(doc, /A receipt is an integrity check/);
});

test('the Jan offline smoke verifies tools, receipt export/verify/cite, and fail-closed checks', async () => {
  const { stdout } = await execFileAsync(
    process.execPath,
    [path.join(exampleDir, 'smoke.mjs')],
    { cwd: repoRoot, timeout: 60000 }
  );
  const result = JSON.parse(stdout);
  assert.equal(result.ok, true);
  assert.equal(result.host, 'jan');
  assert.deepEqual(result.tools, [
    'knolo_get',
    'knolo_search',
    'knolo_status',
    'knolo_verify',
  ]);
  assert.match(result.receiptId, /^qr_[a-f0-9]{24}$/);
  assert.match(result.bundleSha256, /^sha256-[a-f0-9]{64}$/);
  assert.equal(result.missingConfigFailedClosed, true);
  assert.equal(result.tamperedReceiptFailedClosed, true);
});
