import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { openKnoloMcp } from '../dist/index.js';

const encoder = new TextEncoder();

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function allowPolicy() {
  return {
    version: 1,
    default: 'deny',
    rules: [
      {
        effect: 'allow',
        action: 'query',
        principal: 'mcp:reader',
        kind: 'chunk',
      },
      {
        effect: 'allow',
        action: 'read',
        principal: 'mcp:reader',
        kind: 'chunk',
      },
    ],
  };
}

async function listServerTools(server) {
  const client = new Client({
    name: 'knolo-mcp-kite-refresh-test',
    version: '0.0.0',
  });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await Promise.all([
    client.connect(clientTransport),
    server.connect(serverTransport),
  ]);
  try {
    const listed = await client.listTools();
    return listed.tools.map((tool) => tool.name).sort();
  } finally {
    await client.close();
  }
}

async function stampFuture(filePath, offsetMs) {
  const at = new Date(Date.now() + offsetMs);
  await utimes(filePath, at, at);
}

test('openKnoloMcp updates KITE tool availability on successful refresh while preserving startup agentId and fail-closed state', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-kite-refresh-'));
  try {
    const policy = allowPolicy();
    const image = createKnowledgeImageV5({
      policy,
      objects: [
        {
          kind: 'chunk',
          bytes: encoder.encode(
            'Enterprise refunds are available within 30 days.'
          ),
          meta: { namespace: 'support' },
        },
      ],
    });
    const imagePath = path.join(root, 'support.v5');
    const policyPath = path.join(root, 'policy.json');
    await writeFile(imagePath, image.bytes);
    await writeFile(policyPath, JSON.stringify(policy));

    const sharedMount = {
      id: 'shared-skills',
      path: imagePath,
      sha256: sha256(image.bytes),
      stateRoot: image.stateRoot,
      policyPath,
      agents: ['owner', 'helper'],
      principal: 'mcp:reader',
    };
    const privateKiteMount = {
      ...sharedMount,
      id: 'private-kite',
      agents: ['owner'],
      kite: {},
    };
    const baseConfig = {
      agentId: 'helper',
      auditDir: path.join(root, 'audit'),
      mounts: [sharedMount, privateKiteMount],
    };
    const configPath = path.join(root, 'knolo.mcp.json');
    await writeFile(configPath, `${JSON.stringify(baseConfig)}\n`);

    const opened = await openKnoloMcp(configPath);
    const initialTools = await listServerTools(opened.createServer());
    assert.equal(initialTools.includes('knolo_kite_evaluate'), false);
    assert.equal(initialTools.includes('knolo_kite_verify'), false);

    // Grant KITE access to the startup caller and refresh.
    const grantedConfig = {
      ...baseConfig,
      mounts: [
        sharedMount,
        { ...privateKiteMount, agents: ['owner', 'helper'] },
      ],
    };
    await writeFile(configPath, `${JSON.stringify(grantedConfig)}\n`);
    await stampFuture(configPath, 5_000);
    await opened.refresh();

    const grantedTools = await listServerTools(opened.createServer());
    assert.equal(grantedTools.includes('knolo_kite_evaluate'), true);
    assert.equal(grantedTools.includes('knolo_kite_verify'), true);

    // A rejected reload must not alter KITE tool availability.
    const tamperedRevokeConfig = {
      ...baseConfig,
      mounts: [{ ...sharedMount, sha256: '0'.repeat(64) }, privateKiteMount],
    };
    await writeFile(configPath, `${JSON.stringify(tamperedRevokeConfig)}\n`);
    await stampFuture(configPath, 10_000);
    await assert.rejects(() => opened.refresh());

    const afterFailedReload = await listServerTools(opened.createServer());
    assert.equal(afterFailedReload.includes('knolo_kite_evaluate'), true);
    assert.equal(afterFailedReload.includes('knolo_kite_verify'), true);

    // Revoking KITE for startup caller 'helper' must remove KITE tools even if
    // the reloaded config file rewrites agentId to 'owner'.
    const revokedConfig = {
      ...baseConfig,
      agentId: 'owner',
      mounts: [sharedMount, privateKiteMount],
    };
    await writeFile(configPath, `${JSON.stringify(revokedConfig)}\n`);
    await stampFuture(configPath, 15_000);
    await opened.refresh();

    const revokedTools = await listServerTools(opened.createServer());
    assert.equal(revokedTools.includes('knolo_kite_evaluate'), false);
    assert.equal(revokedTools.includes('knolo_kite_verify'), false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
