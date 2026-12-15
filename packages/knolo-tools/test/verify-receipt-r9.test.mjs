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
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-r9-'));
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

function redigest(receipt) {
  const { recordDigest: _recordDigest, ...body } = receipt;
  return {
    ...body,
    recordDigest: digestDomain('openclaw-query-receipt', canonicalCbor(body)),
  };
}
async function receiptFile(root, receiptId) {
  const receiptPath = path.join(root, 'audit', receiptId + '.json');
  return {
    receiptPath,
    receipt: JSON.parse(await readFile(receiptPath, 'utf8')),
  };
}

// Round 9: one test per round 8 review finding on @knolo/tools.

test('r9 A-B2 / B-M2: an inherited textMatcher does not switch the service to unicode-nfkc-v2', async () => {
  Object.defineProperty(Object.prototype, 'textMatcher', {
    configurable: true,
    writable: true,
    value: 'unicode-nfkc-v2',
  });
  let fixtureValue;
  try {
    fixtureValue = await fixture();
  } finally {
    delete Object.prototype.textMatcher;
  }
  const { root, service } = fixtureValue;
  try {
    const result = await service.search(
      { query: 'enterprise refunds' },
      caller
    );
    const { receipt } = await receiptFile(root, result.receipts[0].receiptId);
    assert.equal(receipt.version, 'openclaw-knolo-query-v1');
    assert.equal(
      Object.hasOwn(receipt.queryResult.plan.textQuery, 'matcher'),
      false
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('r9 B-M2: a textMatcher accessor is rejected without being called', async () => {
  let reads = 0;
  await assert.rejects(
    KnoloOpenClawService.create({
      mounts: [],
      auditDir: os.tmpdir(),
      get textMatcher() {
        reads++;
        return 'legacy-v1';
      },
    }),
    (error) =>
      error instanceof KnoloPluginError &&
      /(textMatcher must be a data property|at least one mount)/.test(
        error.message
      )
  );
  // mounts are checked first; with a mount the accessor itself is rejected.
  const { root } = await fixture();
  try {
    await assert.rejects(
      KnoloOpenClawService.create({
        mounts: [
          {
            id: 'support',
            path: path.join(root, 'support.v5'),
            sha256: 'ab'.repeat(32),
            stateRoot: 'sha256-' + 'cd'.repeat(32),
            policyPath: path.join(root, 'policy.json'),
            agents: ['support-agent'],
            principal,
          },
        ],
        auditDir: path.join(root, 'audit'),
        get textMatcher() {
          reads++;
          return 'legacy-v1';
        },
      }),
      /textMatcher must be a data property, not an accessor/
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
  assert.equal(reads, 0);
});

test('r9 A-M5: verifyReceipt folds the recorded query once, not once per term', async () => {
  const { root, service } = await fixture();
  try {
    const query = 'annual enterprise refunds available days';
    const result = await service.search({ query }, caller);
    const receiptId = result.receipts[0].receiptId;
    const { receipt } = await receiptFile(root, receiptId);
    assert.ok(receipt.queryResult.plan.textQuery.terms.length >= 4);
    const saved = String.prototype.toLowerCase;
    let calls = 0;
    String.prototype.toLowerCase = function () {
      if (String(this) === query) calls++;
      return saved.call(this);
    };
    try {
      await service.verifyReceipt(receiptId);
    } finally {
      String.prototype.toLowerCase = saved;
    }
    assert.equal(calls, 2);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('r9 sweep: verifyReceipt compares the authorization without toJSON', async () => {
  const { root, service } = await fixture();
  try {
    const result = await service.search(
      { query: 'enterprise refunds' },
      caller
    );
    const receiptId = result.receipts[0].receiptId;
    const { receiptPath, receipt } = await receiptFile(root, receiptId);
    const forged = redigest({
      ...receipt,
      authorization: {
        ...receipt.authorization,
        allowedHits: [],
        deniedHits: [],
      },
    });
    await writeFile(receiptPath, JSON.stringify(forged));
    Object.defineProperty(Array.prototype, 'toJSON', {
      configurable: true,
      writable: true,
      value: () => [],
    });
    try {
      await assert.rejects(
        service.verifyReceipt(receiptId),
        /Knolo receipt authorization mismatch/
      );
    } finally {
      delete Array.prototype.toJSON;
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('r9 B-B1: a v1 receipt whose plan is an EQL string is rejected without reading String.prototype', async () => {
  const { root, service } = await fixture();
  try {
    const result = await service.search(
      { query: 'enterprise refunds' },
      caller
    );
    const receiptId = result.receipts[0].receiptId;
    const { receiptPath, receipt } = await receiptFile(root, receiptId);
    const forged = redigest({
      ...receipt,
      queryResult: { ...receipt.queryResult, plan: 'FROM chunk' },
    });
    await writeFile(receiptPath, JSON.stringify(forged));
    let calls = 0;
    Object.defineProperty(String.prototype, 'textQuery', {
      configurable: true,
      get() {
        calls++;
        return undefined;
      },
    });
    try {
      await assert.rejects(
        service.verifyReceipt(receiptId),
        /V5 query plan must be/
      );
    } finally {
      delete String.prototype.textQuery;
    }
    assert.equal(calls, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('r9 sweep: search and verifyReceipt write no array element through an inherited setter', async () => {
  const { root, service } = await fixture('unicode-nfkc-v2');
  const indices = ['0', '1', '2', '3'];
  let targeted = 0;
  for (const key of indices) {
    Object.defineProperty(Array.prototype, key, {
      configurable: true,
      set(value) {
        const frames = (new Error().stack ?? '').split('\n').slice(2);
        const caller = frames.find((frame) => !frame.includes('<anonymous>'));
        if (caller !== undefined && caller.includes('/knolo-tools/dist/'))
          targeted++;
        Object.defineProperty(this, key, {
          configurable: true,
          enumerable: true,
          writable: true,
          value,
        });
      },
    });
  }
  let result;
  let verified;
  try {
    result = await service.search({ query: 'enterprise refunds' }, caller);
    await service.verifyReceipt(result.receipts[0].receiptId);
    verified = true;
  } finally {
    for (const key of indices) delete Array.prototype[key];
    await rm(root, { recursive: true, force: true });
  }
  assert.equal(targeted, 0);
  assert.equal(result.hits.length, 1);
  assert.equal(result.receipts.length, 1);
  assert.ok(verified);
});
