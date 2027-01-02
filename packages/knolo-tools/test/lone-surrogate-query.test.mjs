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
      principal: 'mcp:reader',
      kind: 'chunk',
    },
    { effect: 'allow', action: 'read', principal: 'mcp:reader', kind: 'chunk' },
  ],
};

async function createServiceFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-surrogate-'));
  const image = createKnowledgeImageV5({
    actor: 'tools-surrogate-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Annual enterprise refunds apply.'),
        meta: { path: 'policy/refunds.md' },
      },
    ],
  });
  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, `${JSON.stringify(policy, null, 2)}\n`);
  const service = await KnoloOpenClawService.create({
    auditDir: path.join(root, 'audit'),
    mounts: [
      {
        id: 'support',
        path: imagePath,
        sha256: createHash('sha256').update(image.bytes).digest('hex'),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'mcp:reader',
      },
    ],
  });
  return { root, image, service };
}

const caller = { agentId: 'mcp' };

test('search rejects a lone surrogate in the query with QUERY_INVALID', async () => {
  const { root, service } = await createServiceFixture();
  try {
    // Control: the same words without the surrogate still answer.
    const result = await service.search({ query: 'refunds' }, caller);
    assert.ok(Array.isArray(result.hits));
    assert.equal(result.hits.length, 1);

    for (const query of [
      'refunds \ud800',
      '\ud800refunds',
      'refunds \udc00',
      '\ud800',
      '\udc00',
    ]) {
      await assert.rejects(
        service.search({ query }, caller),
        (error) =>
          error instanceof KnoloPluginError &&
          error.code === 'QUERY_INVALID' &&
          error.message === 'query must not contain lone UTF-16 surrogates.',
        JSON.stringify(query)
      );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('search still accepts a query that contains a well-formed surrogate pair', async () => {
  const { root, service } = await createServiceFixture();
  try {
    // U+1F600 is encoded as a surrogate pair and must not be mistaken for a lone one.
    const result = await service.search({ query: 'refunds \u{1f600}' }, caller);
    assert.equal(result.hits.length, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('get rejects a lone surrogate in objectId with QUERY_INVALID', async () => {
  const { root, image, service } = await createServiceFixture();
  try {
    for (const objectId of ['\ud800', `${image.objects[0].id}\udc00`]) {
      await assert.rejects(
        service.get(
          { imageId: 'support', objectId, stateRoot: image.stateRoot },
          caller
        ),
        (error) =>
          error instanceof KnoloPluginError &&
          error.code === 'QUERY_INVALID' &&
          error.message === 'objectId must not contain lone UTF-16 surrogates.',
        JSON.stringify(objectId)
      );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
