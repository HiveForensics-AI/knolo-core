import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import * as core from '@knolo/core';

import {
  searchKnowledgeImageV5,
  V5_SEARCH_STOPWORDS,
} from '../../cli/bin/v5-search.mjs';
import { KNOLO_SEARCH_STOPWORDS, KnoloOpenClawService } from '../dist/index.js';

test('knolo query and knolo_search return the same result root', async (t) => {
  assert.deepEqual([...V5_SEARCH_STOPWORDS], [...KNOLO_SEARCH_STOPWORDS]);
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-parity-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const policy = { version: 1, default: 'allow', rules: [] };
  const image = core.createKnowledgeImageV5({
    actor: 'parity-test',
    policy,
    objects: [
      '# Deploy with Docker\n\nBuild an image and deploy it.',
      '# Billing\n\nRefunds for annual plans take 30 days.',
      '# Plans\n\nEvery plan has a trial.',
      '# Moving from v13\n\nA "quoted" word.',
    ].map((text) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(text),
      meta: {},
    })),
  });
  const imagePath = path.join(root, 'docs.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const service = await KnoloOpenClawService.create({
    auditDir: path.join(root, 'audit'),
    mounts: [
      {
        id: 'docs',
        path: imagePath,
        sha256: createHash('sha256').update(image.bytes).digest('hex'),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'mcp:reader',
      },
    ],
  });
  const mounted = core.mountKnowledgeImageV5(image.bytes);
  for (const query of [
    'How do I deploy Docker?',
    'annual refunds for docker',
    '"annual plans"',
    'docker OR "every plan" OR docker',
    '(billing), v13!',
    'Ｄｏｃｋｅｒ   image',
    'nothing matches zebra',
    'zebra',
    '"a \\"quoted\\" word" moving',
  ]) {
    const found = await service.search({ query, limit: 3 }, { agentId: 'mcp' });
    const result = searchKnowledgeImageV5(core, mounted, query, 3);
    assert.equal(result.planRoot, found.receipts[0].planRoot, query);
    assert.equal(result.resultRoot, found.receipts[0].resultRoot, query);
  }
});
