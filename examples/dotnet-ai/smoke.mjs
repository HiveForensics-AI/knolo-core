import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../../', import.meta.url));
const folder = await mkdtemp(path.join(tmpdir(), 'knolo dotnet '));
const run = (command, args) =>
  execFileSync(command, args, {
    cwd,
    encoding: 'utf8',
    timeout: 120_000,
    stdio: ['ignore', 'pipe', 'inherit'],
  });

try {
  const config = run(process.execPath, [
    'examples/google_adk_python/prepare-fixture.mjs',
    folder,
  ]).trim();
  const output = run('dotnet', [
    'run',
    '--file',
    'examples/dotnet-ai/Knolo.cs',
    '--',
    config,
  ]);
  // A first run may include SDK setup messages before the JSON line.
  const result = JSON.parse(output.trim().split(/\r?\n/).at(-1));
  assert.equal(result.modelCalled, false);
  assert.equal(result.imageId, 'support-policy');
  assert.match(result.receiptId, /^qr_[a-f0-9]+$/);

  const { mounts } = JSON.parse(await readFile(config, 'utf8'));
  const receipt = JSON.parse(
    await readFile(
      path.join(folder, 'audit', result.receiptId + '.json'),
      'utf8'
    )
  );
  assert.equal(receipt.version, 'openclaw-knolo-query-v1');
  assert.equal(receipt.receiptId, result.receiptId);
  assert.equal(receipt.imageId, result.imageId);
  assert.equal(receipt.stateRoot, mounts[0].stateRoot);
  assert.equal(receipt.hitCount, 1);
  assert.equal(receipt.match, 'all');
  console.log(JSON.stringify(result));
} finally {
  await rm(folder, { recursive: true, force: true, maxRetries: 3 });
}
