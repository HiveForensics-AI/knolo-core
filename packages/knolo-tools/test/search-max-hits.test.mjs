import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createKnowledgeImageV5 } from '@knolo/core';

import { KnoloOpenClawService } from '../dist/index.js';

const policy = {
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

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function createTwoMountService(maxHits) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-max-hits-'));
  const mounts = [];
  for (const id of ['a', 'b']) {
    const image = createKnowledgeImageV5({
      actor: 'tools-max-hits-test',
      policy,
      objects: [1, 2, 3].map((index) => ({
        kind: 'chunk',
        bytes: new TextEncoder().encode(`refund policy ${id} ${index}`),
        meta: {},
      })),
    });
    const imagePath = path.join(root, `${id}.v5`);
    const policyPath = path.join(root, `${id}-policy.json`);
    await writeFile(imagePath, image.bytes);
    await writeFile(policyPath, `${JSON.stringify(policy, null, 2)}\n`);
    mounts.push({
      id,
      path: imagePath,
      sha256: sha256(image.bytes),
      stateRoot: image.stateRoot,
      policyPath,
      agents: ['mcp'],
      principal: 'mcp:reader',
    });
  }
  const service = await KnoloOpenClawService.create({
    auditDir: path.join(root, 'audit'),
    maxHits,
    mounts,
  });
  return { root, service };
}

test('search limit bounds the total hits across mounts, not each mount', async () => {
  const { root, service } = await createTwoMountService(2);
  try {
    // No explicit limit: maxHits is the ceiling for one search.
    const capped = await service.search(
      { query: 'refund' },
      { agentId: 'mcp' }
    );
    assert.equal(capped.hits.length, 2);
    assert.equal(capped.receipts.length, 2);
    for (const receipt of capped.receipts) {
      await service.verifyReceipt(receipt.receiptId);
    }

    const limited = await service.search(
      { query: 'refund', limit: 1 },
      { agentId: 'mcp' }
    );
    assert.equal(limited.hits.length, 1);
    assert.equal(limited.hits[0].imageId, 'a');
    assert.equal(limited.receipts.length, 2);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('search still returns hits from a later mount within the limit', async () => {
  const { root, service } = await createTwoMountService(8);
  try {
    const result = await service.search(
      { query: 'refund', limit: 4 },
      { agentId: 'mcp' }
    );
    assert.equal(result.hits.length, 4);
    assert.deepEqual(
      result.hits.map((hit) => hit.imageId),
      ['a', 'a', 'a', 'b']
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
