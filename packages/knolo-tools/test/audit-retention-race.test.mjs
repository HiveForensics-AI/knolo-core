import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { unlinkSync } from 'node:fs';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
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
      principal: 'box:reader',
      kind: 'chunk',
    },
    { effect: 'allow', action: 'read', principal: 'box:reader', kind: 'chunk' },
  ],
};

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function createServicePair(maxAuditRecords) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-audit-race-'));
  const image = createKnowledgeImageV5({
    actor: 'audit-race-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'refund policy applies within 30 days of purchase'
        ),
        meta: { path: 'skills/SKILL.md' },
      },
    ],
  });
  const imagePath = path.join(root, 'pack.knolo');
  const policyPath = path.join(root, 'policy.json');
  const auditDir = path.join(root, 'audit');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const config = {
    auditDir,
    maxAuditRecords,
    mounts: [
      {
        id: 'skills',
        path: imagePath,
        sha256: sha256(image.bytes),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'box:reader',
      },
    ],
  };
  const serviceA = await KnoloOpenClawService.create(config);
  const serviceB = await KnoloOpenClawService.create(config);
  return { root, auditDir, serviceA, serviceB };
}

test('audit eviction succeeds when another writer unlinks the oldest receipt concurrently', async (t) => {
  const { root, auditDir, serviceA } = await createServicePair(1);
  t.after(() => rm(root, { recursive: true, force: true }));

  const caller = { agentId: 'mcp' };
  const first = await serviceA.search({ query: 'refund' }, caller);
  const firstFile = path.join(auditDir, `${first.receipts[0].receiptId}.json`);

  let calls = 0;
  let removed = false;
  const second = await serviceA.search({ query: 'refund' }, caller, () => {
    calls += 1;
    // Call 1 runs before makeAuditSpace; call 2 runs inside makeAuditSpace right before unlink.
    if (calls === 2) {
      removed = true;
      unlinkSync(firstFile);
    }
  });

  assert.equal(removed, true);
  assert.equal(second.hits.length, 1);
  await serviceA.verifyReceipt(second.receipts[0].receiptId);
  const files = (await readdir(auditDir)).filter((name) =>
    name.endsWith('.json')
  );
  assert.deepEqual(files, [`${second.receipts[0].receiptId}.json`]);
});

test('two services sharing auditDir handle concurrent eviction without AUDIT_UNAVAILABLE', async (t) => {
  const { root, auditDir, serviceA, serviceB } = await createServicePair(2);
  t.after(() => rm(root, { recursive: true, force: true }));

  const caller = { agentId: 'mcp' };
  const runs = [];
  for (let index = 0; index < 8; index += 1) {
    runs.push(serviceA.search({ query: 'refund' }, caller));
    runs.push(serviceB.search({ query: 'refund' }, caller));
  }
  const results = await Promise.all(runs);
  assert.equal(results.length, 16);
  for (const result of results) {
    assert.equal(result.hits.length, 1);
  }
  const files = (await readdir(auditDir)).filter((name) =>
    name.endsWith('.json')
  );
  assert.equal(files.length >= 1 && files.length <= 3, true);
});
