import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  createKnowledgeImageV5,
  foldUnicodeNfkcCasefoldV2,
  queryKnowledgeImageV5,
} from '@knolo/core';

import { KnoloOpenClawService } from '../dist/index.js';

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
    { effect: 'allow', action: 'read', principal: 'box:reader', kind: 'chunk' },
  ],
};
const caller = { agentId: 'helper' };

async function serviceFor(text) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-streamsafe-'));
  const auditDir = path.join(root, 'audit');
  await mkdir(auditDir, { recursive: true });
  const policyPath = path.join(root, 'policy.json');
  await writeFile(policyPath, JSON.stringify(policy));
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('see ' + text + ' end'),
        meta: { path: 'a.md' },
      },
    ],
  });
  const imagePath = path.join(root, 'a.v5');
  await writeFile(imagePath, image.bytes);
  const service = await KnoloOpenClawService.create({
    auditDir,
    textMatcher: 'unicode-nfkc-v2',
    mounts: [
      {
        id: 'a',
        path: imagePath,
        sha256: createHash('sha256').update(image.bytes).digest('hex'),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['helper'],
        principal: 'box:reader',
      },
    ],
  });
  return { root, auditDir, service, image };
}

test('r3 M2: search folds a Stream-Safe term once, like the object text', async () => {
  const x = 'a' + '\u0316'.repeat(29) + '\u0345\u0301';
  const once = foldUnicodeNfkcCasefoldV2(x);
  const twice = foldUnicodeNfkcCasefoldV2(once);
  assert.notEqual(once, x);
  assert.notEqual(twice, once);
  assert.equal(foldUnicodeNfkcCasefoldV2(twice), twice);

  for (const [label, text, expected] of [
    ['raw', x, { x: 1, once: 0 }],
    ['once', once, { x: 0, once: 1 }],
    ['twice', twice, { x: 0, once: 1 }],
  ]) {
    const { root, auditDir, service, image } = await serviceFor(text);
    try {
      for (const [qLabel, query] of [
        ['x', x],
        ['once', once],
        ['x', '"' + x + '"'],
      ]) {
        const result = await service.search({ query }, caller);
        assert.equal(
          result.hits.length,
          expected[qLabel],
          label + '/' + qLabel
        );
        // Same hits as the core with the term as the caller wrote it.
        const direct = queryKnowledgeImageV5(image, {
          version: 2,
          source: 'knowledge-image-v5',
          kind: 'chunk',
          filters: [],
          search: null,
          limit: 10,
          textQuery: {
            mode: 'any',
            rank: 'id',
            matcher: 'unicode-nfkc-v2',
            terms: [{ text: qLabel === 'x' ? x : once, phrase: false }],
          },
        });
        assert.equal(
          result.hits.length,
          direct.hits.length,
          label + '/' + qLabel
        );
        const receiptId = result.receipts[0].receiptId;
        const receipt = JSON.parse(
          await readFile(path.join(auditDir, receiptId + '.json'), 'utf8')
        );
        assert.equal(receipt.queryResult.plan.version, 2);
        await service.verifyReceipt(receiptId);
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }
});
