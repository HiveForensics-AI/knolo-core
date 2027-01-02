import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoloOpenClawService } from '../dist/index.js';

const caller = { agentId: 'mcp' };
const policy = {
  version: 1,
  default: 'deny',
  rules: ['query', 'read'].flatMap((action) =>
    ['chunk', 'source'].map((kind) => ({
      effect: 'allow',
      action,
      principal: 'mcp:reader',
      kind,
    }))
  ),
};

async function mount(t, image) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-source-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const imagePath = path.join(root, 'notes.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  return KnoloOpenClawService.create({
    auditDir: path.join(root, 'audit'),
    mounts: [
      {
        id: 'notes',
        path: imagePath,
        sha256: createHash('sha256').update(image.bytes).digest('hex'),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'mcp:reader',
      },
    ],
  });
}

function imageWith(meta) {
  return createKnowledgeImageV5({
    actor: 'hit-source-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Refunds take 30 days.'),
        meta,
      },
    ],
  });
}

async function searchAndGet(t, image) {
  const service = await mount(t, image);
  const found = await service.search({ query: 'refunds' }, caller);
  assert.ok(found.hits.length > 0);
  const [hit] = found.hits;
  const { imageId, objectId, stateRoot } = hit;
  const read = await service.get({ imageId, objectId, stateRoot }, caller);
  await service.verifyReceipt(hit.receiptId);
  return [hit, read].map((result) =>
    Object.fromEntries(
      ['source', 'locator', 'when', 'agent']
        .filter((key) => key in result)
        .map((key) => [key, result[key]])
    )
  );
}

test('search and get name the file, place, time, and agent of a box chunk', async (t) => {
  const meta = {
    scope: 'sessions',
    path: 'sessions/demo/chat_history.jsonl',
    locator: 'turn 4',
    when: '2026-12-01T10:00:00.000Z',
    agent: 'helper',
  };
  const expected = {
    source: meta.path,
    locator: meta.locator,
    when: meta.when,
    agent: meta.agent,
  };
  const results = await searchAndGet(t, imageWith(meta));
  assert.deepEqual(results, [expected, expected]);
});

test('search and get name the file of a skill or persona object', async (t) => {
  const meta = { namespace: 'billing', source: 'references/refunds.md' };
  const expected = { source: 'references/refunds.md' };
  const results = await searchAndGet(t, imageWith(meta));
  assert.deepEqual(results, [expected, expected]);
});

test('search and get name the document of a migrated V4 block', async (t) => {
  const meta = { legacyBlockId: 0, docId: 'docs/refunds.md', namespace: null };
  const expected = { source: 'docs/refunds.md' };
  const results = await searchAndGet(t, imageWith(meta));
  assert.deepEqual(results, [expected, expected]);
});

test('an object without a usable source has no source field', async (t) => {
  for (const meta of [
    {},
    { source: null, path: 7 },
    { source: '' },
    { source: 'x'.repeat(5000) },
  ]) {
    assert.deepEqual(await searchAndGet(t, imageWith(meta)), [{}, {}]);
  }
});
