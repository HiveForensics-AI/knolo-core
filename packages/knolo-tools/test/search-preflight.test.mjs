import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createKnowledgeImageV5 } from '@knolo/core';

import { KnoloOpenClawService } from '../dist/index.js';

const caller = { agentId: 'planner' };
const request = { query: '"public transit"', limit: 1 };

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-search-preflight-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const auditDir = path.join(root, 'audit');
  await mkdir(auditDir);
  const policy = {
    version: 1,
    default: 'deny',
    rules: [
      { action: 'read', effect: 'allow', kind: 'chunk' },
      { action: 'query', effect: 'allow', kind: 'chunk' },
      { action: 'query', effect: 'deny', principal: 'display' },
    ],
  };
  const image = createKnowledgeImageV5({
    actor: 'public-guide',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Public transit timetable.'),
        meta: { path: 'public/timetable.md' },
      },
    ],
  });
  const pins = {
    path: path.join(root, 'guide.v5'),
    policyPath: path.join(root, 'policy.json'),
    sha256: createHash('sha256').update(image.bytes).digest('hex'),
    stateRoot: image.stateRoot,
  };
  await writeFile(pins.path, image.bytes);
  await writeFile(pins.policyPath, JSON.stringify(policy));
  const service = await KnoloOpenClawService.create({
    auditDir,
    maxQueryBytes: 16,
    maxHits: 2,
    mounts: [
      { ...pins, id: 'guide', agents: ['planner'], principal: 'reader' },
      { ...pins, id: 'staff', agents: ['editor'], principal: 'reader' },
      { ...pins, id: 'board', agents: ['planner'], principal: 'display' },
    ],
  });
  return { service, auditDir, stateRoot: image.stateRoot };
}

test('two ready aliases can have different search permissions', async (t) => {
  const { service, auditDir } = await fixture(t);
  assert.deepEqual(
    service.status(caller).map(({ imageId, status }) => [imageId, status]),
    [
      ['guide', 'ready'],
      ['board', 'ready'],
    ]
  );
  await assert.rejects(
    service.search({ ...request, imageIds: ['board'] }, caller),
    {
      code: 'ACCESS_DENIED',
    }
  );
  assert.deepEqual(await readdir(auditDir), []);
  const result = await service.search(
    { ...request, imageIds: ['guide'] },
    caller
  );
  assert.equal(result.hits.length, 1);
  await service.verifyReceipt(result.receipts[0].receiptId);
  await assert.rejects(service.search(request, caller), {
    code: 'ACCESS_DENIED',
  });
});

test('preflightSearch lets a host select queryable mounts without spending a receipt', async (t) => {
  const { service, auditDir, stateRoot } = await fixture(t);
  const rows = service.preflightSearch(request, caller);
  assert.deepEqual(rows, [
    { imageId: 'guide', stateRoot, queryAllowed: true },
    { imageId: 'board', stateRoot, queryAllowed: false },
  ]);
  assert.deepEqual(
    service.preflightSearch(
      { query: 'nohits', imageIds: ['board', 'guide'] },
      caller
    ),
    [rows[1], rows[0]]
  );
  assert.deepEqual(await readdir(auditDir), []);
  const imageIds = rows
    .filter((row) => row.queryAllowed)
    .map((row) => row.imageId);
  const result = await service.search({ ...request, imageIds }, caller);
  assert.deepEqual(
    result.hits.map((hit) => hit.imageId),
    ['guide']
  );
  assert.deepEqual(await readdir(auditDir), [
    `${result.receipts[0].receiptId}.json`,
  ]);
  await service.verifyReceipt(result.receipts[0].receiptId);
});

test('preflightSearch validates the same request and caller as search', async (t) => {
  const { service, auditDir } = await fixture(t);
  for (const [overrides, code] of [
    [{ query: '   ' }, 'QUERY_INVALID'],
    [{ query: '"unclosed' }, 'QUERY_INVALID'],
    [{ query: 'é'.repeat(9) }, 'QUERY_INVALID'],
    [{ limit: 3 }, 'QUERY_INVALID'],
    [{ imageIds: [] }, 'QUERY_INVALID'],
    [{ imageIds: ['guide', 'guide'] }, 'QUERY_INVALID'],
    [{ imageIds: ['guide', 'staff'] }, 'ACCESS_DENIED'],
    [{ imageIds: ['missing'] }, 'IMAGE_UNAVAILABLE'],
  ]) {
    const invalid = { ...request, ...overrides };
    assert.throws(() => service.preflightSearch(invalid, caller), { code });
    await assert.rejects(service.search(invalid, caller), { code });
  }
  assert.throws(
    () => service.preflightSearch(request, { agentId: 'visitor' }),
    {
      code: 'ACCESS_DENIED',
    }
  );
  assert.deepEqual(await readdir(auditDir), []);
});

test('preflightSearch checks policy without reading image bytes', async (t) => {
  const { service } = await fixture(t);
  const { image } = service.readAuthorizedMount('guide', caller);
  const bytes = image.bytes;
  let reads = 0;
  Object.defineProperty(image, 'bytes', {
    get() {
      reads++;
      return bytes;
    },
  });
  const selected = { ...request, imageIds: ['guide'] };
  const rows = service.preflightSearch(selected, caller);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].queryAllowed, true);
  assert.equal(reads, 0);
  await service.search(selected, caller);
  assert.ok(reads > 0);
});
