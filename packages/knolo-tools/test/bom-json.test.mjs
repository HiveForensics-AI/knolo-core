import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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

test('loadMount reads a policy file saved with a UTF-8 byte order mark', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-bom-policy-'));
  try {
    const image = createKnowledgeImageV5({
      actor: 'tools-bom-policy-test',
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
    await writeFile(imagePath, image.bytes);
    await writeFile(
      policyPath,
      `\uFEFF${JSON.stringify(policy, null, 2).replaceAll('\n', '\r\n')}\r\n`
    );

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

    const found = await service.search(
      { query: 'enterprise refunds' },
      { agentId: 'mcp' }
    );
    assert.equal(found.hits.length, 1);
    assert.match(found.hits[0].excerpt, /Annual enterprise refunds/);

    const receiptId = found.receipts[0].receiptId;
    const receiptPath = path.join(root, 'audit', `${receiptId}.json`);
    const rawReceipt = await readFile(receiptPath, 'utf8');
    await writeFile(
      receiptPath,
      `\uFEFF${rawReceipt.replaceAll('\n', '\r\n')}`
    );
    await service.verifyReceipt(receiptId);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
