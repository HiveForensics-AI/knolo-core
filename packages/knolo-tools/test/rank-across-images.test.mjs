import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createKnowledgeImageV5 } from '@knolo/core';

import { KnoloOpenClawService } from '../dist/index.js';

const policy = { version: 1, default: 'allow' };
const caller = { agentId: 'owner' };

const NOTE = 'Travel notes\nA refund for a train ticket takes a while.';
const SHARED = 'Shared page\nThe refund window is open.';
const LONG = 'Billing\nThe refund window is thirty days.';
const TITLE = 'Refund window: thirty days\nAsk the billing team.';

// Three images. The mount order puts the weakest matches first.
const IMAGES = [
  ['notes', [NOTE, SHARED]],
  ['wiki', [LONG, SHARED]],
  ['policies', [TITLE]],
];

async function openService(t, images = IMAGES, options = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-rank-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const auditDir = path.join(root, 'audit');
  await mkdir(auditDir);
  const policyPath = path.join(root, 'policy.json');
  await writeFile(policyPath, JSON.stringify(policy));
  const mounts = [];
  for (const [id, texts] of images) {
    const image = createKnowledgeImageV5({
      policy,
      objects: texts.map((text) => ({
        kind: 'chunk',
        bytes: new TextEncoder().encode(text),
        meta: {},
      })),
    });
    const file = path.join(root, `${id}.v5`);
    await writeFile(file, image.bytes);
    mounts.push({
      id,
      path: file,
      sha256: createHash('sha256').update(image.bytes).digest('hex'),
      stateRoot: image.stateRoot,
      policyPath,
      agents: ['owner'],
      principal: 'owner',
    });
  }
  return KnoloOpenClawService.create({ auditDir, mounts, ...options });
}

const listOf = (result) =>
  result.hits.map((hit) => `${hit.imageId}: ${hit.excerpt.split('\n')[0]}`);

test('the hits of several images are in one list, best match first', async (t) => {
  const service = await openService(t);
  const query = 'refund window thirty days';
  const expected = [
    'policies: Refund window: thirty days',
    'wiki: Billing',
    'notes: Shared page',
    'wiki: Shared page',
    'notes: Travel notes',
  ];

  // "notes" has no text with every word, so its hits are partial matches.
  const result = await service.search({ query }, caller);
  assert.deepEqual(
    result.receipts.map((receipt) => receipt.match),
    ['partial', 'all', 'all']
  );
  const wikiShared = 'wiki: Shared page';
  assert.deepEqual(
    listOf(result),
    expected.filter((entry) => entry !== wikiShared)
  );

  // With OR every image returns all its matches. The page that is in two
  // images keeps the order in which the images were searched.
  const any = 'refund OR window OR thirty OR days';
  assert.deepEqual(
    listOf(await service.search({ query: any }, caller)),
    expected
  );
  const imageIds = ['wiki', 'policies', 'notes'];
  const swapped = [...expected];
  swapped.splice(2, 2, 'wiki: Shared page', 'notes: Shared page');
  assert.deepEqual(
    listOf(await service.search({ query: any, imageIds }, caller)),
    swapped
  );
});

test('receipts, limits and a search in one image stay as they were', async (t) => {
  const service = await openService(t);
  const query = 'refund OR window OR thirty OR days';
  const all = await service.search({ query }, caller);
  assert.deepEqual(
    all.receipts.map((receipt) => receipt.imageId),
    ['notes', 'wiki', 'policies']
  );
  for (const receipt of all.receipts) {
    await service.verifyReceipt(receipt.receiptId, caller);
    const single = await service.search(
      { query, imageIds: [receipt.imageId] },
      caller
    );
    assert.deepEqual(
      all.hits
        .filter((hit) => hit.imageId === receipt.imageId)
        .map((hit) => hit.objectId),
      single.hits.map((hit) => hit.objectId)
    );
  }
  const limited = await service.search({ query, limit: 1 }, caller);
  assert.deepEqual(listOf(limited), [
    'policies: Refund window: thirty days',
    'wiki: Billing',
    'notes: Shared page',
  ]);
  const nothing = await service.search({ query: 'submarine' }, caller);
  assert.deepEqual(nothing.hits, []);
});

test('more hits than one query plan allows are still returned', async (t) => {
  const pages = (name) =>
    Array.from({ length: 501 }, (_, i) => `${name} ${i}\nA refund note.`);
  const images = [
    ['left', pages('Left')],
    ['right', [...pages('Right'), TITLE]],
  ];
  const service = await openService(t, images, { maxHits: 1000 });
  const { hits } = await service.search({ query: 'refund' }, caller);
  assert.equal(hits.length, 1003);
  assert.equal(new Set(hits.map((hit) => hit.objectId)).size, 1003);
  assert.equal(hits[0].excerpt, TITLE);
});
