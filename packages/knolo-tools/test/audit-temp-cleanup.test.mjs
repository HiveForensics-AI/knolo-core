import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  readdir,
  rm,
  utimes,
  writeFile,
} from 'node:fs/promises';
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

async function createServiceFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-audit-temp-'));
  const image = createKnowledgeImageV5({
    actor: 'audit-temp-test',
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
  const auditDir = path.join(root, 'audit');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, `${JSON.stringify(policy, null, 2)}\n`);
  await mkdir(auditDir, { recursive: true });
  const service = await KnoloOpenClawService.create({
    auditDir,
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
  return { root, auditDir, service };
}

test('a receipt write prunes stale temp files and keeps live ones', async () => {
  const { root, auditDir, service } = await createServiceFixture();
  try {
    const staleTemp = `.qr_${'a'.repeat(24)}.${randomUUID()}.tmp`;
    const freshTemp = `.er_${'b'.repeat(24)}.${randomUUID()}.tmp`;
    const unrelated = 'keep-me.tmp';
    for (const name of [staleTemp, freshTemp, unrelated]) {
      await writeFile(path.join(auditDir, name), '{"partial":true}\n');
    }
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await utimes(
      path.join(auditDir, staleTemp),
      twoHoursAgo,
      twoHoursAgo
    );

    const result = await service.search({ query: 'refunds' }, { agentId: 'mcp' });
    assert.equal(result.receipts.length > 0, true);

    const names = await readdir(auditDir);
    assert.equal(names.includes(staleTemp), false, 'stale temp file survived');
    assert.equal(names.includes(freshTemp), true, 'live temp file was deleted');
    assert.equal(names.includes(unrelated), true, 'unrelated file was deleted');
    assert.equal(
      names.some((name) => /^(?:qr|er)_[a-f0-9]{24}\.json$/u.test(name)),
      true,
      'the new receipt was not written'
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
