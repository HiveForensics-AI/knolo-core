import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../..');
const CONFIG_PATH = path.join(REPO_ROOT, 'examples/droid/mcp.json');
const SMOKE_PATH = path.join(REPO_ROOT, 'examples/droid/smoke.mjs');

test('Factory Droid mcp.json template pins @knolo/mcp@0.2.5 over stdio with an absolute config path', () => {
  const config = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
  const knolo = config.mcpServers?.knolo;
  assert.ok(knolo, 'mcpServers.knolo must exist');
  assert.equal(knolo.type, 'stdio');
  assert.equal(knolo.command, 'npx');
  assert.equal(knolo.disabled, false);
  assert.deepEqual(knolo.args.slice(0, 3), [
    '-y',
    '@knolo/mcp@0.2.5',
    '--config',
  ]);
  assert.ok(path.isAbsolute(knolo.args[3]));
});

test('Factory Droid offline smoke test passes end to end', async () => {
  const { stdout } = await execFileAsync(process.execPath, [SMOKE_PATH], {
    cwd: REPO_ROOT,
  });
  const parsed = JSON.parse(stdout);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.host, 'droid');
  assert.equal(parsed.verified, true);
  assert.equal(parsed.missingConfigFailedClosed, true);
  assert.equal(parsed.tamperedPinFailedClosed, true);
  assert.equal(parsed.tamperedStateRootFailedClosed, true);
  assert.ok(parsed.receiptId.startsWith('qr_'));
});
