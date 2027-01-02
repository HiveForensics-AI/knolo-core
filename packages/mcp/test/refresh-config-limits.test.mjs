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

async function bumpMtime(filePath, offsetMs) {
  const when = new Date(Date.now() + offsetMs);
  await utimes(filePath, when, when);
}

test('live config reload applies updated maxImageBytes, maxExcerptBytes, and maxQueryBytes', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-limits-'));
  let client;
  try {
    const policy = allowPolicy();
    const policyPath = path.join(root, 'policy.json');
    await writeFile(policyPath, JSON.stringify(policy));

    const smallImage = createKnowledgeImageV5({
      policy,
      objects: [
        {
          kind: 'chunk',
          bytes: encoder.encode(
            'Initial small support handbook entry for refunds.'
          ),
          meta: { namespace: 'support' },
        },
      ],
    });
    const largeText =
      'Expanded enterprise refund handbook section. ' +
      'Detailed policy clause alpha beta gamma. '.repeat(80);
    const largeImage = createKnowledgeImageV5({
      policy,
      objects: [
        {
          kind: 'chunk',
          bytes: encoder.encode(largeText),
          meta: { namespace: 'support' },
        },
      ],
    });
    assert.ok(
      largeImage.bytes.byteLength > smallImage.bytes.byteLength + 512,
      'large image should exceed small image cap'
    );

    const imagePath = path.join(root, 'support.v5');
    await writeFile(imagePath, smallImage.bytes);

    const initialConfig = {
      agentId: 'mcp',
      auditDir: path.join(root, 'audit'),
      maxImageBytes: smallImage.bytes.byteLength + 128,
      maxExcerptBytes: 1600,
      maxQueryBytes: 4096,
      mounts: [
        {
          id: 'support-policy',
          path: imagePath,
          sha256: sha256(smallImage.bytes),
          stateRoot: smallImage.stateRoot,
          policyPath,
          agents: ['mcp'],
          principal: 'mcp:reader',
        },
      ],
    };
    const configPath = path.join(root, 'knolo-mcp.json');
    await writeFile(
      configPath,
      `${JSON.stringify(initialConfig, null, 2)}
`
    );

    const opened = await openKnoloMcp(configPath);
    client = new Client({ name: 'knolo-mcp-limits-test', version: '0.0.0' });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    await Promise.all([
      client.connect(clientTransport),
      opened.server.connect(serverTransport),
    ]);

    const before = await client.callTool({
      name: 'knolo_search',
      arguments: { query: 'refunds' },
    });
    assert.notEqual(before.isError, true);

    // Grow the image past the startup maxImageBytes and raise maxImageBytes,
    // tighten maxExcerptBytes to 32, and tighten maxQueryBytes to 12 in config.
    await writeFile(imagePath, largeImage.bytes);
    await bumpMtime(imagePath, 5_000);
    const updatedConfig = {
      ...initialConfig,
      maxImageBytes: largeImage.bytes.byteLength + 4096,
      maxExcerptBytes: 32,
      maxQueryBytes: 12,
      mounts: [
        {
          ...initialConfig.mounts[0],
          sha256: sha256(largeImage.bytes),
          stateRoot: largeImage.stateRoot,
        },
      ],
    };
    await writeFile(
      configPath,
      `${JSON.stringify(updatedConfig, null, 2)}
`
    );
    await bumpMtime(configPath, 5_000);

    // Search with a short query succeeds against the larger image and uses the new maxExcerptBytes.
    const after = await client.callTool({
      name: 'knolo_search',
      arguments: { query: 'handbook' },
    });
    assert.notEqual(after.isError, true, after.content[0]?.text);
    assert.equal(after.structuredContent.hits.length, 1);
    assert.equal(
      after.structuredContent.hits[0].stateRoot,
      largeImage.stateRoot
    );
    assert.ok(
      Buffer.byteLength(after.structuredContent.hits[0].excerpt, 'utf8') <= 32,
      'reloaded maxExcerptBytes should cap returned excerpt bytes'
    );

    // Query exceeding the reloaded maxQueryBytes (12) is rejected.
    const tooLong = await client.callTool({
      name: 'knolo_search',
      arguments: { query: 'expanded enterprise refund handbook' },
    });
    assert.equal(tooLong.isError, true);
    assert.match(tooLong.content[0].text, /query exceeds 12 UTF-8 bytes/);

    // Lowering maxImageBytes below the mounted image fails closed without
    // corrupting the previously mounted state once the config is restored.
    const tooSmallConfig = {
      ...updatedConfig,
      maxImageBytes: 64,
    };
    await writeFile(
      configPath,
      `${JSON.stringify(tooSmallConfig, null, 2)}
`
    );
    await bumpMtime(configPath, 10_000);
    const rejected = await client.callTool({
      name: 'knolo_search',
      arguments: { query: 'handbook' },
    });
    assert.equal(rejected.isError, true);
    assert.match(rejected.content[0].text, /IMAGE_UNAVAILABLE/);

    await writeFile(
      configPath,
      `${JSON.stringify(updatedConfig, null, 2)}
`
    );
    await bumpMtime(configPath, 15_000);
    const recovered = await client.callTool({
      name: 'knolo_search',
      arguments: { query: 'handbook' },
    });
    assert.notEqual(recovered.isError, true, recovered.content[0]?.text);
    assert.equal(
      recovered.structuredContent.hits[0].stateRoot,
      largeImage.stateRoot
    );
  } finally {
    if (client) await client.close();
    await rm(root, { recursive: true, force: true });
  }
});
