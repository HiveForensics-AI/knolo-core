import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  canonicalCbor,
  createKnowledgeImageV5,
  digestDomain,
} from '@knolo/core';

import { KnoloOpenClawService, KnoloPluginError } from '../dist/index.js';

const encoder = new TextEncoder();
const principal = 'openclaw:support-agent';
const policy = {
  version: 1,
  default: 'deny',
  rules: [
    { effect: 'allow', action: 'query', principal, kind: 'chunk' },
    { effect: 'allow', action: 'read', principal, kind: 'chunk' },
  ],
};
const caller = { agentId: 'support-agent', sessionId: 'session-1' };

async function fixture(textMatcher) {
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
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-r8-'));
  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const service = await KnoloOpenClawService.create({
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
    ...(textMatcher ? { textMatcher } : {}),
  });
  return { root, service };
}

// Round 8: one test per round 7 review finding on @knolo/tools. "A" is the
// first review, "B" the second.

test('r8 A-B2 / B-M2: search reads request.query once', async () => {
  for (const textMatcher of [undefined, 'unicode-nfkc-v2']) {
    const { root, service } = await fixture(textMatcher);
    try {
      let reads = 0;
      const request = {
        get query() {
          reads++;
          if (reads === 1) return 'enterprise refunds';
          throw new Error('second read of request.query');
        },
      };
      const result = await service.search(request, caller);
      assert.equal(result.hits.length, 1);
      assert.equal(reads, 1, String(textMatcher));
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }
});

test('r8 A-M4 / B-m2: the receipt matcher check uses captured intrinsics', async () => {
  const { root, service } = await fixture();
  try {
    const result = await service.search(
      { query: 'enterprise refunds' },
      caller
    );
    const receiptId = result.receipts[0].receiptId;
    const original = Object.prototype.hasOwnProperty;
    Object.prototype.hasOwnProperty = function (key) {
      return key === 'matcher' ? true : Reflect.apply(original, this, [key]);
    };
    try {
      await service.verifyReceipt(receiptId);
    } finally {
      Object.prototype.hasOwnProperty = original;
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('r8 B-m2: a receipt file that is not a JSON object is rejected before any field is read', async () => {
  const { root, service } = await fixture();
  try {
    const result = await service.search(
      { query: 'enterprise refunds' },
      caller
    );
    const receiptId = result.receipts[0].receiptId;
    const receiptPath = path.join(root, 'audit', receiptId + '.json');
    const receipt = JSON.parse(await readFile(receiptPath, 'utf8'));
    for (const content of ['[]', '5', '"x"']) {
      await writeFile(receiptPath, content);
      let calls = 0;
      Object.defineProperty(Array.prototype, 'imageId', {
        configurable: true,
        get() {
          calls++;
          return 'support';
        },
      });
      try {
        await assert.rejects(
          () => service.verifyReceipt(receiptId),
          (error) =>
            error instanceof KnoloPluginError &&
            error.code === 'IMAGE_INVALID' &&
            error.message === 'Knolo receipt must be a JSON object.'
        );
      } finally {
        delete Array.prototype.imageId;
      }
      assert.equal(calls, 0);
    }
    await writeFile(receiptPath, JSON.stringify(receipt));
    await service.verifyReceipt(receiptId);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('r8 B-m4: a unicode-nfkc-v2 query with a lone surrogate is a query error', async () => {
  const { root, service } = await fixture('unicode-nfkc-v2');
  try {
    for (const query of ['\ud800abc', 'enterprise \udc00', 'refunds\ud83d']) {
      await assert.rejects(
        () => service.search({ query }, caller),
        (error) =>
          error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
      );
    }
    // A well-formed pair is fine.
    const ok = await service.search(
      { query: 'enterprise \ud83d\ude00' },
      caller
    );
    assert.ok(Array.isArray(ok.hits));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
