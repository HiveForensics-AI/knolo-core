// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoloOpenClawService } from '@knolo/tools';

function prepare(dir) {
  const principal = 'tiny:planner';
  const policy = {
    version: 1,
    default: 'deny',
    rules: ['query', 'read'].map((action) => ({
      effect: 'allow',
      action,
      principal,
      kind: 'chunk',
    })),
  };
  const policyPath = join(dir, 'policy.json');
  writeFileSync(policyPath, JSON.stringify(policy));
  const agentId = 'planner';
  const editions = [1, 2].map((reserve) => {
    const bytes = new TextEncoder().encode(`headroom\n预留空间 ${reserve} GiB`);
    const image = createKnowledgeImageV5({
      policy,
      objects: [{ kind: 'chunk', bytes, meta: { namespace: 'storage' } }],
    });
    const path = join(dir, `rule-${reserve}.v5`);
    writeFileSync(path, image.bytes);
    return {
      id: 'storage',
      path,
      policyPath,
      principal,
      agents: [agentId],
      stateRoot: image.stateRoot,
      sha256: createHash('sha256').update(image.bytes).digest('hex'),
    };
  });
  const [old, current] = editions;
  for (const [name, mounts] of Object.entries({
    old: [old],
    current: [current],
    both: [{ ...old, id: 'archive' }, current],
  })) {
    const auditDir = join(dir, name + '-audit');
    const config = { agentId, auditDir, mounts };
    writeFileSync(join(dir, name + '.json'), JSON.stringify(config));
  }
}

async function replay(configPath) {
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  const row = JSON.parse(readFileSync(0, 'utf8'));
  const service = await KnoloOpenClawService.create(config);
  await service.verifyReceipt(row.receiptId);
  const path = join(config.auditDir, row.receiptId + '.json');
  const record = JSON.parse(readFileSync(path, 'utf8'));
  assert.equal(record.receiptId, row.receiptId);
  assert.equal(record.caller.agentId, config.agentId);
  assert.equal(record.caller.sessionId, 'huggingface_hub.MCPClient');
  assert.equal(record.query, 'headroom');
  assert.equal(record.imageId, row.imageId, 'receipt from another mount');
  assert.equal(record.stateRoot, row.stateRoot);
  const { objectId, start, end } = row;
  assert.deepEqual(record.returned, [{ objectId, start, end }]);
  const page = await service.get(row, record.caller);
  assert.equal(page.content, row.content, 'content differs from the local image');
}

const [command, path] = process.argv.slice(2);
if (command === 'prepare') prepare(path);
else if (command === 'replay') await replay(path);
else throw new Error('Expected prepare <directory> or replay <config>');
