import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const here = path.dirname(fileURLToPath(import.meta.url));
const server = JSON.parse(await readFile(path.join(here, 'mcp.json'), 'utf8'))
  .mcpServers.knolo;
const cli = path.resolve(here, '../../packages/cli/bin/knolo.mjs');
const bin = path.resolve(here, '../../packages/mcp/bin/knolo-mcp.mjs');
const fixture = path.resolve(here, '../google_adk_python/prepare-fixture.mjs');
const client = new Client({ name: 'kiro-smoke', version: '1.0.0' });

function node(...args) {
  return execFileSync(process.execPath, args, {
    encoding: 'utf8',
    timeout: 30_000,
  });
}

async function call(name, args = {}) {
  const result = await client.callTool({ name, arguments: args });
  assert.notEqual(result.isError, true, result.content[0]?.text);
  return result.structuredContent;
}

// Keep the config flag from Kiro. Substitute local files for npx and the placeholder.
assert.equal(server.command, 'npx');
assert.deepEqual(server.args, [
  '-y',
  '@knolo/mcp@0.2.4',
  '--config',
  '/absolute/knolo-mcp.json',
]);
const flag = server.args[2];
const dir = await mkdtemp(path.join(tmpdir(), 'knolo-kiro-'));
try {
  const config = node(fixture, dir).trim();
  const {
    mounts: [mount],
  } = JSON.parse(await readFile(config, 'utf8'));
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [bin, flag, config],
    })
  );
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((tool) => tool.name).sort(), [
    'knolo_get',
    'knolo_search',
    'knolo_status',
    'knolo_verify',
  ]);
  const { mounts } = await call('knolo_status');
  assert.equal(mounts[0].status, 'ready');
  const imageId = mounts[0].imageId;
  assert.equal(imageId, mount.id);
  const { results } = await call('knolo_verify', { imageId });
  assert.equal(results[0].valid, true);
  assert.equal(results[0].byteSha256, mount.sha256);

  const { hits, receipts } = await call('knolo_search', {
    imageIds: [imageId],
    query: 'enterprise refunds',
    limit: 1,
  });
  assert.equal(hits.length, 1);
  const { objectId, stateRoot, receiptId } = hits[0];
  assert.equal(hits[0].imageId, imageId);
  assert.equal(stateRoot, mount.stateRoot);
  assert.equal(receiptId, receipts[0].receiptId);
  assert.match(receiptId, /^qr_[a-f0-9]{24}$/);
  const page = await call('knolo_get', { imageId, objectId, stateRoot });
  assert.equal(
    page.content,
    'Annual enterprise refunds are available within 30 days.'
  );
  const stale = await client.callTool({
    name: 'knolo_get',
    arguments: { imageId, objectId, stateRoot: `sha256-${'0'.repeat(64)}` },
  });
  assert.equal(stale.isError, true);
  assert.match(stale.content[0].text, /^STATE_ROOT_MISMATCH/);
  assert.equal(stale.structuredContent, undefined);

  const bundle = path.join(dir, 'refunds.receipt.json');
  node(
    cli,
    'receipt',
    'export',
    receiptId,
    '--config',
    config,
    '--redact',
    '--out',
    bundle
  );
  const pair = [bundle, '--pack', mount.path];
  const check = JSON.parse(node(cli, 'receipt', 'verify', ...pair));
  assert.equal(check.ok, true);
  assert.equal(check.receiptId, receiptId);
  assert.equal(check.redactedCaller, true);
  assert.equal(check.integrity, 'record-and-replay');
  assert.equal(check.decision, 'allow');
  const cite = JSON.parse(node(cli, 'receipt', 'cite', ...pair));
  const hash = createHash('sha256')
    .update(await readFile(bundle))
    .digest('hex');
  assert.deepEqual(cite, {
    version: 'knolo-verified-answer-v1',
    bundleSha256: `sha256-${hash}`,
    pack: { byteSha256: mount.sha256, stateRoot },
  });

  // Receipt IDs and bundle hashes change on each run. Print the stable fields.
  console.log(
    JSON.stringify({
      imageId,
      objectId,
      stateRoot,
      integrity: check.integrity,
      citation: cite.version,
    })
  );
} finally {
  try {
    await client.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
