import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs, { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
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

async function createServiceFixture(mountPolicy = policy) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-get-root-'));
  const image = createKnowledgeImageV5({
    actor: 'tools-get-root-test',
    policy: mountPolicy,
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
  await writeFile(policyPath, `${JSON.stringify(mountPolicy, null, 2)}\n`);
  const service = await KnoloOpenClawService.create({
    auditDir: path.join(root, 'audit'),
    mounts: [
      {
        id: 'support',
        path: imagePath,
        sha256: sha256(image.bytes),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'mcp:reader',
      },
    ],
  });
  return { root, image, service };
}

test('mount reads only the file view and keeps an independent V5 snapshot', async (t) => {
  const { root, image, service } = await createServiceFixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  const imagePath = path.join(root, 'support.v5');
  const frame = Buffer.alloc(image.bytes.length + 16, 0xff);
  const file = frame.subarray(8, -8);
  file.set(image.bytes);
  const readFile = fs.readFile;
  try {
    fs.readFile = async (name, ...args) =>
      name === imagePath ? file : readFile(name, ...args);
    syncBuiltinESMExports();
    await service.reload();
    const caller = { agentId: 'mcp' };
    const mounted = service.readAuthorizedMount('support', caller);
    assert.equal(mounted.byteSha256, sha256(image.bytes));
    assert.equal(Buffer.isBuffer(mounted.image.bytes), false);
    file.fill(0);
    assert.deepEqual(mounted.image.bytes, image.bytes);
    await assert.rejects(service.verify('support', caller), {
      code: 'IMAGE_INVALID',
    });
  } finally {
    fs.readFile = readFile;
    syncBuiltinESMExports();
  }
});

test('get rejects malformed stateRoot with QUERY_INVALID before checking mount equality', async () => {
  const { root, image, service } = await createServiceFixture();
  try {
    for (const badRoot of [
      'not-a-root',
      `sha256-${'A'.repeat(64)}`,
      'sha256-1234',
      null,
      undefined,
      123,
    ]) {
      await assert.rejects(
        service.get(
          {
            imageId: 'support',
            objectId: image.objects[0].id,
            stateRoot: badRoot,
          },
          { agentId: 'mcp' }
        ),
        (error) =>
          error instanceof KnoloPluginError &&
          error.code === 'QUERY_INVALID' &&
          error.message === 'stateRoot must be a V5 SHA-256 root.'
      );
    }

    await assert.rejects(
      service.get(
        {
          imageId: 'support',
          objectId: image.objects[0].id,
          stateRoot: `sha256-${'0'.repeat(64)}`,
        },
        { agentId: 'mcp' }
      ),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'STATE_ROOT_MISMATCH'
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('get keeps blanket read deny before stateRoot validation', async () => {
  const denyPolicy = { version: 1, default: 'deny', rules: [] };
  const { root, image, service } = await createServiceFixture(denyPolicy);
  try {
    await assert.rejects(
      service.get(
        {
          imageId: 'support',
          objectId: image.objects[0].id,
          stateRoot: 'not-a-root',
        },
        { agentId: 'mcp' }
      ),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'ACCESS_DENIED'
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
