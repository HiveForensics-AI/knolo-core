import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createKnowledgeImageV5 } from '@knolo/core';

import { KnoloOpenClawService, KnoloPluginError } from '../dist/index.js';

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
    {
      effect: 'allow',
      action: 'read',
      principal: 'box:reader',
      kind: 'chunk',
    },
  ],
};

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function fixture(maxExcerptBytes) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-excerpt-'));
  const image = createKnowledgeImageV5({
    actor: 'excerpt-limit-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        // The first code point takes 4 UTF-8 bytes.
        bytes: new TextEncoder().encode('\u{1F600} refunds are available'),
        meta: { path: 'emoji.txt' },
      },
    ],
  });
  const imagePath = path.join(root, 'emoji.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const config = {
    auditDir: path.join(root, 'audit'),
    maxExcerptBytes,
    mounts: [
      {
        id: 'emoji',
        path: imagePath,
        sha256: sha256(image.bytes),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['owner'],
        principal: 'box:reader',
      },
    ],
  };
  return { root, config };
}

test('maxExcerptBytes below one UTF-8 code point is rejected at startup', async () => {
  for (const maxExcerptBytes of [1, 2, 3]) {
    const { root, config } = await fixture(maxExcerptBytes);
    try {
      await assert.rejects(
        KnoloOpenClawService.create(config),
        (error) =>
          error instanceof KnoloPluginError &&
          error.code === 'IMAGE_INVALID' &&
          /maxExcerptBytes must be an integer between 4 and/.test(
            error.message
          ),
        `maxExcerptBytes=${maxExcerptBytes}`
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }
});

test('maxExcerptBytes of 4 returns a whole 4-byte code point', async () => {
  const { root, config } = await fixture(4);
  try {
    const service = await KnoloOpenClawService.create(config);
    const result = await service.search(
      { query: 'refunds' },
      { agentId: 'owner' }
    );
    assert.equal(result.hits.length, 1);
    assert.equal(result.hits[0].excerpt, '\u{1F600}');
    assert.equal(result.hits[0].start, 0);
    assert.equal(result.hits[0].end, 4);
    await service.verifyReceipt(result.receipts[0].receiptId);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
