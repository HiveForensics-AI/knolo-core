import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createKnowledgeImageV5 } from '@knolo/core';

import { KnoloOpenClawService } from '../dist/index.js';

// Round 9: KnoloOpenClawService.create validates and uses only a copy of the
// configuration's own data properties, so an optional field on a polluted
// Object.prototype never becomes a setting.
const encoder = new TextEncoder();
const principal = 'openclaw:support-agent';
const policy = {
  version: 1,
  default: 'deny',
  rules: [{ effect: 'allow', action: 'query', principal, kind: 'chunk' }],
};
const caller = { agentId: 'support-agent', sessionId: 'session-1' };

async function configFixture() {
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'Annual enterprise refunds are available within 30 days.'
        ),
        meta: {},
      },
    ],
  });
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-own-r9-'));
  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const config = {
    mounts: [
      {
        id: 'support',
        path: imagePath,
        sha256: createHash('sha256').update(image.bytes).digest('hex'),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['support-agent'],
        principal,
      },
    ],
    auditDir: path.join(root, 'audit'),
  };
  return { root, config };
}

test('r9: create ignores optional configuration fields on a polluted Object.prototype', async () => {
  const { root, config } = await configFixture();
  const polluted = {
    maxQueryBytes: 1,
    sourceRoots: ['relative/root'],
    grokHome: '/polluted-grok-home',
  };
  for (const [key, value] of Object.entries(polluted))
    Object.defineProperty(Object.prototype, key, {
      configurable: true,
      writable: true,
      value,
    });
  try {
    const service = await KnoloOpenClawService.create(config);
    const result = await service.search(
      { query: 'enterprise refunds' },
      caller
    );
    assert.equal(result.hits.length, 1);
  } finally {
    for (const key of Object.keys(polluted)) delete Object.prototype[key];
    await rm(root, { recursive: true, force: true });
  }
});

test('r9: a nested accessor in the configuration is rejected without being called', async () => {
  const { root, config } = await configFixture();
  let reads = 0;
  Object.defineProperty(config.mounts[0], 'principal', {
    enumerable: true,
    get() {
      reads++;
      return principal;
    },
  });
  try {
    await assert.rejects(
      KnoloOpenClawService.create(config),
      /mounts\.0\.principal must be a data property, not an accessor/
    );
    assert.equal(reads, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
