import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  mkdtemp,
  mkdir,
  readdir,
  rm,
  utimes,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';

const [{ Client }, { InMemoryTransport }, mcp] = await Promise.all([
  import('@modelcontextprotocol/client'),
  import('@modelcontextprotocol/server'),
  import('../dist/index.js'),
]);
const { openKnoloMcp } = mcp;

const policy = {
  version: 1,
  default: 'deny',
  rules: [
    {
      effect: 'allow',
      action: 'query',
      principal: 'box:reader',
      kind: 'chunk',
    },
    { effect: 'allow', action: 'read', principal: 'box:reader', kind: 'chunk' },
  ],
};

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function imageFor(text) {
  return createKnowledgeImageV5({
    actor: 'knolo-box',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from(text),
        meta: { path: 'skills/SKILL.md' },
      },
    ],
  });
}

async function setup(t, configOverrides = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-refresh-limits-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const auditDir = path.join(root, 'audit-before');
  await mkdir(auditDir, { mode: 0o700 });
  const image = imageFor(
    'Annual enterprise refunds are available within 30 days.'
  );
  const imagePath = path.join(root, 'local.v5');
  const policyPath = path.join(root, 'policy.json');
  const configPath = path.join(root, 'knolo-mcp.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, `${JSON.stringify(policy)}\n`);
  const config = {
    agentId: 'receiver',
    auditDir,
    mounts: [
      {
        id: 'local',
        path: imagePath,
        sha256: sha256(image.bytes),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['receiver'],
        principal: 'box:reader',
      },
    ],
    ...(typeof configOverrides === 'function'
      ? configOverrides(image)
      : configOverrides),
  };
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

  const opened = await openKnoloMcp(configPath);
  const client = new Client({ name: 'knolo-refresh-test', version: '0.0.0' });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await Promise.all([
    client.connect(clientTransport),
    opened.server.connect(serverTransport),
  ]);
  t.after(() => client.close());

  async function rewriteConfig(nextConfig) {
    await writeFile(configPath, `${JSON.stringify(nextConfig, null, 2)}\n`);
    const when = new Date(Date.now() + 5000);
    await utimes(configPath, when, when);
  }

  return {
    root,
    auditDir,
    image,
    imagePath,
    config,
    configPath,
    client,
    rewriteConfig,
  };
}

test('a config reload applies tightened excerpt limits and the new audit directory', async (t) => {
  const { root, auditDir, config, client, rewriteConfig } = await setup(t, {
    maxExcerptBytes: 1600,
  });

  const before = await client.callTool({
    name: 'knolo_search',
    arguments: { query: 'refunds' },
  });
  assert.notEqual(before.isError, true, JSON.stringify(before));
  assert.ok(Buffer.byteLength(before.structuredContent.hits[0].excerpt) > 8);
  const receiptsBefore = await readdir(auditDir);
  assert.equal(receiptsBefore.length, 1);

  const nextAuditDir = path.join(root, 'audit-after');
  await mkdir(nextAuditDir, { mode: 0o700 });
  await rewriteConfig({
    ...config,
    auditDir: nextAuditDir,
    maxExcerptBytes: 8,
  });

  const after = await client.callTool({
    name: 'knolo_search',
    arguments: { query: 'refunds' },
  });
  assert.notEqual(after.isError, true, JSON.stringify(after));
  assert.ok(Buffer.byteLength(after.structuredContent.hits[0].excerpt) <= 8);
  assert.deepEqual(await readdir(auditDir), receiptsBefore);
  assert.equal((await readdir(nextAuditDir)).length, 1);
});

test('a config reload applies a raised maxImageBytes to a rebuilt image', async (t) => {
  const { image, imagePath, config, client, rewriteConfig } = await setup(
    t,
    (initial) => ({ maxImageBytes: initial.bytes.length })
  );

  const before = await client.callTool({
    name: 'knolo_search',
    arguments: { query: 'refunds' },
  });
  assert.notEqual(before.isError, true, JSON.stringify(before));

  const rebuilt = imageFor(
    'Annual enterprise refunds are available within 30 days. ' +
      'Quarterly hardware rebates are posted on Fridays and include a receipt.'
  );
  assert.ok(rebuilt.bytes.length > image.bytes.length);
  await writeFile(imagePath, rebuilt.bytes);
  const when = new Date(Date.now() + 5000);
  await utimes(imagePath, when, when);
  await rewriteConfig({
    ...config,
    maxImageBytes: rebuilt.bytes.length,
    mounts: [
      {
        ...config.mounts[0],
        sha256: sha256(rebuilt.bytes),
        stateRoot: rebuilt.stateRoot,
      },
    ],
  });

  const after = await client.callTool({
    name: 'knolo_search',
    arguments: { query: 'rebates' },
  });
  assert.notEqual(after.isError, true, JSON.stringify(after));
  assert.equal(after.structuredContent.hits.length, 1);
  assert.equal(after.structuredContent.hits[0].stateRoot, rebuilt.stateRoot);
});

test('a config reload keeps maxHits at its startup value', async (t) => {
  const { config, client, rewriteConfig } = await setup(t, { maxHits: 1 });

  await rewriteConfig({ ...config, maxHits: 8, maxExcerptBytes: 8 });
  const after = await client.callTool({
    name: 'knolo_search',
    arguments: { query: 'refunds', limit: 8 },
  });
  assert.notEqual(after.isError, true, JSON.stringify(after));
  assert.equal(after.structuredContent.hits.length, 1);
  assert.ok(Buffer.byteLength(after.structuredContent.hits[0].excerpt) <= 8);
});
