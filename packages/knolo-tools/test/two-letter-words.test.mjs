import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoloOpenClawService } from '../dist/index.js';

const caller = { agentId: 'owner' };
const policy = { version: 1, default: 'allow' };
const TEXTS = [
  'The travel policy covers trains and economy flights.',
  'The HR policy gives new parents sixteen weeks of leave.',
  'The S3 bucket keeps logs for ninety days.',
  'The V4 store keeps logs in one file.',
  'Appendix x lists the vitamin C content of each product.',
];

async function openService(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-short-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const auditDir = path.join(root, 'audit');
  await mkdir(auditDir);
  const policyPath = path.join(root, 'policy.json');
  await writeFile(policyPath, JSON.stringify(policy));
  const image = createKnowledgeImageV5({
    policy,
    objects: TEXTS.map((text) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(text),
      meta: {},
    })),
  });
  const file = path.join(root, 'notes.v5');
  await writeFile(file, image.bytes);
  return KnoloOpenClawService.create({
    auditDir,
    mounts: [
      {
        id: 'notes',
        path: file,
        sha256: createHash('sha256').update(image.bytes).digest('hex'),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['owner'],
        principal: 'owner',
      },
    ],
  });
}

test('a word of two characters is searched', async (t) => {
  const service = await openService(t);
  const [travel, hr, s3, v4] = TEXTS;
  for (const [query, match, texts] of [
    ['policy', 'all', [hr, travel]],
    ['HR policy', 'all', [hr]],
    ['hr', 'all', [hr]],
    ['S3 logs', 'all', [s3]],
    ['V4 logs', 'all', [v4]],
    ['S3 OR HR', 'any', [hr, s3]],
    // No text has "V5", so these match only the other word.
    ['V5 logs', 'partial', [s3, v4]],
  ]) {
    const { hits, receipts } = await service.search({ query }, caller);
    assert.equal(receipts[0].match, match, query);
    const found = hits.map((hit) => hit.excerpt);
    assert.deepEqual(found.sort(), texts, query);
  }
});

test('single characters and stopwords are still dropped', async (t) => {
  const service = await openService(t);
  for (const query of ['x', 'C', 'x c', 'of', 'is it in']) {
    const { hits, receipts } = await service.search({ query }, caller);
    assert.deepEqual(hits, [], query);
    assert.equal(receipts[0].match, 'none', query);
  }
});

test('a word of two characters without a letter changes nothing', async (t) => {
  const service = await openService(t);
  for (const query of [
    'logs 30',
    'logs -- bucket',
    'logs && bucket',
    '🚀 logs',
  ]) {
    const { receipts } = await service.search({ query }, caller);
    assert.equal(receipts[0].match, 'all', query);
  }
});
