import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createKnowledgeImageV5 } from '@knolo/core';

import { KnoloOpenClawService } from '../dist/index.js';

const caller = { agentId: 'reader' };
const principal = 'public:reader';
const policy = {
  version: 1,
  default: 'deny',
  rules: [{ effect: 'allow', action: 'query', principal, kind: 'chunk' }],
};

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-image-ids-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const auditDir = path.join(root, 'audit');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(policyPath, JSON.stringify(policy));

  async function mount(id, text) {
    const image = createKnowledgeImageV5({
      policy,
      objects: [
        { kind: 'chunk', bytes: new TextEncoder().encode(text), meta: {} },
      ],
    });
    const imagePath = path.join(root, `${id}.v5`);
    await writeFile(imagePath, image.bytes);
    return {
      id,
      path: imagePath,
      sha256: createHash('sha256').update(image.bytes).digest('hex'),
      stateRoot: image.stateRoot,
      policyPath,
      agents: [caller.agentId],
      principal,
    };
  }

  const service = await KnoloOpenClawService.create({
    auditDir,
    maxAuditRecords: 2,
    mounts: [
      await mount('trams', 'Trams stop at the museum.'),
      await mount('ferries', 'Ferries leave the harbor.'),
    ],
  });
  return { service, auditDir };
}

test('explicit search pairs the hit with its receipt after a zero-hit image', async (t) => {
  const { service } = await fixture(t);
  const result = await service.search(
    { query: 'museum', imageIds: ['ferries', 'trams'] },
    caller
  );
  assert.deepEqual(
    result.receipts.map(({ imageId, match }) => [imageId, match]),
    [
      ['ferries', 'none'],
      ['trams', 'all'],
    ]
  );
  assert.equal(result.hits.length, 1);
  assert.equal(result.hits[0].receiptId, result.receipts[1].receiptId);
  for (const { receiptId } of result.receipts) {
    await service.verifyReceipt(receiptId);
  }
});

test('search rejects a missing imageIds slot as QUERY_INVALID', async (t) => {
  const { service } = await fixture(t);
  const imageIds = ['ferries', 'trams'];
  delete imageIds[0];
  await assert.rejects(service.search({ query: 'museum', imageIds }, caller), {
    name: 'KnoloPluginError',
    code: 'QUERY_INVALID',
  });
});

test('a later gap in imageIds cannot replace a receipt from the previous search', async (t) => {
  const imageIds = ['ferries', 'trams'];
  delete imageIds[1];
  await assertInvalidSelection(t, imageIds);
});

test('search rejects a revoked imageIds proxy as QUERY_INVALID', async (t) => {
  const { proxy, revoke } = Proxy.revocable(['trams'], {});
  revoke();
  await assertInvalidSelection(t, proxy);
});

test('search rejects a throwing imageIds ownership check as QUERY_INVALID', async (t) => {
  const imageIds = new Proxy(['trams'], {
    getOwnPropertyDescriptor() {
      throw new Error('unreadable descriptor');
    },
  });
  await assertInvalidSelection(t, imageIds);
});

test('search rejects a throwing imageIds getter as QUERY_INVALID', async (t) => {
  const imageIds = ['ferries', 'trams'];
  Object.defineProperty(imageIds, 1, {
    get() {
      throw new Error('unreadable image ID');
    },
  });
  await assertInvalidSelection(t, imageIds);
});

async function assertInvalidSelection(t, imageIds) {
  const { service, auditDir } = await fixture(t);
  const { receipts } = await service.search(
    { query: 'museum', imageIds: ['ferries', 'trams'] },
    caller
  );
  await assert.rejects(service.search({ query: 'harbor', imageIds }, caller), {
    name: 'KnoloPluginError',
    code: 'QUERY_INVALID',
  });
  assert.deepEqual(
    (await readdir(auditDir)).sort(),
    receipts.map(({ receiptId }) => `${receiptId}.json`).sort()
  );
  for (const { receiptId } of receipts) {
    await service.verifyReceipt(receiptId);
  }
}

test('search resolves the same image IDs it checked for duplicates', async (t) => {
  const { service } = await fixture(t);
  const imageIds = ['ferries', 'trams'];
  let reads = 0;
  Object.defineProperty(imageIds, 1, {
    get() {
      return ++reads === 1 ? 'trams' : 'ferries';
    },
  });
  const { receipts } = await service.search(
    { query: 'museum', imageIds },
    caller
  );
  assert.equal(reads, 1);
  assert.deepEqual(
    receipts.map(({ imageId }) => imageId),
    ['ferries', 'trams']
  );
});
