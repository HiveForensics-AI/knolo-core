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

async function fixture() {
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
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'Payroll exports are restricted to finance admins.'
        ),
        meta: {},
      },
    ],
  });
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-receipt-'));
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

async function searchAndRead(root, service, query) {
  const result = await service.search({ query }, caller);
  const receiptId = result.receipts[0].receiptId;
  const receiptPath = path.join(root, 'audit', `${receiptId}.json`);
  const receipt = JSON.parse(await readFile(receiptPath, 'utf8'));
  return { receiptId, receiptPath, receipt };
}

test('search records the original caller when a host reuses it across runs', async (t) => {
  const { root, service } = await fixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  const shared = { ...caller, runId: 'first' };
  const first = service.search({ query: 'refunds' }, shared);
  shared.runId = 'second';
  const second = service.search({ query: 'payroll' }, shared);
  shared.runId = 'third';

  const results = await Promise.all([first, second]);
  for (const [index, runId] of ['first', 'second'].entries()) {
    const { receiptId } = results[index].receipts[0];
    await service.verifyReceipt(receiptId);
    const file = path.join(root, 'audit', `${receiptId}.json`);
    const saved = JSON.parse(await readFile(file, 'utf8'));
    assert.deepEqual(saved.caller, { ...caller, runId });
  }
});

test('verifyReceipt replays a search when caller metadata changes during the write', async (t) => {
  const { root, service } = await fixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  const shared = { ...caller };
  const pending = service.search({ query: 'refunds' }, shared);
  await Promise.resolve();
  shared.sessionId = 'session-2';
  const { receipts } = await pending;
  await service.verifyReceipt(receipts[0].receiptId);
});

test('queued evidence retains the supplied caller and outcome roots', async (t) => {
  const { root, service } = await fixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  const { id, byteSha256, stateRoot } = service.readAuthorizedMount(
    'support',
    caller
  );
  const input = {
    imageId: id,
    byteSha256,
    stateRoot,
    caller: { ...caller },
    tool: 'knolo_kar_verify',
    graphSha256: null,
    outcome: { ok: true, roots: { stateRoot } },
  };
  const original = structuredClone(input);
  const pending = service.writeEvidenceReceipt(input);
  input.caller.sessionId = 'session-2';
  input.outcome.ok = false;
  input.outcome.roots.stateRoot = `sha256-${'a'.repeat(64)}`;
  const receipt = await pending;
  assert.deepEqual(receipt.caller, original.caller);
  assert.deepEqual(receipt.outcome, original.outcome);
  const file = path.join(root, 'audit', `${receipt.receiptId}.json`);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), receipt);
});

test('verifyReceipt accepts receipts written for every search shape', async () => {
  const { root, service } = await fixture();
  try {
    for (const query of [
      'enterprise refunds',
      'Enterprise   REFUNDS',
      'enterprise OR payroll',
      'enterprise zebra',
      'zebra',
      'the of',
      '"annual enterprise" refunds',
      '"say \\"enterprise\\"" refunds',
    ]) {
      const { receiptId } = await searchAndRead(root, service, query);
      await service.verifyReceipt(receiptId);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('verifyReceipt rejects query text that names a different search', async () => {
  const { root, service } = await fixture();
  try {
    const { receiptId, receiptPath, receipt } = await searchAndRead(
      root,
      service,
      'enterprise refunds'
    );
    assert.equal(receipt.match, 'all');
    await writeFile(
      receiptPath,
      JSON.stringify(redigest({ ...receipt, query: 'payroll exports' }))
    );
    await assert.rejects(
      service.verifyReceipt(receiptId),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'IMAGE_INVALID' &&
        /query text does not match its plan/.test(error.message)
    );
    // Dropped words may still differ: the text only has to contain the terms.
    await writeFile(
      receiptPath,
      JSON.stringify(
        redigest({ ...receipt, query: 'the enterprise refunds, please' })
      )
    );
    await service.verifyReceipt(receiptId);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('verifyReceipt rejects a match the replayed result does not imply', async () => {
  const { root, service } = await fixture();
  try {
    const { receiptId, receiptPath, receipt } = await searchAndRead(
      root,
      service,
      'enterprise refunds'
    );
    for (const match of ['none', 'partial', 'any', 'bogus']) {
      await writeFile(
        receiptPath,
        JSON.stringify(redigest({ ...receipt, match }))
      );
      await assert.rejects(
        service.verifyReceipt(receiptId),
        (error) =>
          error instanceof KnoloPluginError &&
          error.code === 'IMAGE_INVALID' &&
          /match does not agree with its result/.test(error.message),
        `match ${match} should be rejected`
      );
    }
    const missing = await searchAndRead(root, service, 'zebra');
    assert.equal(missing.receipt.match, 'none');
    await writeFile(
      missing.receiptPath,
      JSON.stringify(redigest({ ...missing.receipt, match: 'all' }))
    );
    await assert.rejects(
      service.verifyReceipt(missing.receiptId),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'IMAGE_INVALID'
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('verifyReceipt rejects mismatched receiptId, forged version, non-string query, and invalid returned entries', async () => {
  const { root, service } = await fixture();
  try {
    const { receiptId, receiptPath, receipt } = await searchAndRead(
      root,
      service,
      'enterprise refunds'
    );

    // 1. Copying an unmodified valid receipt under a different receiptId must fail.
    const copiedId = 'qr_ffffffffffffffffffffffff';
    await writeFile(
      path.join(root, 'audit', `${copiedId}.json`),
      await readFile(receiptPath)
    );
    await assert.rejects(
      service.verifyReceipt(copiedId),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'IMAGE_INVALID'
    );

    // 2. Non-object JSON, forged version, blank createdAt, non-string query, non-array returned, and null spans must fail.
    const invalidPayloads = [
      null,
      redigest({ ...receipt, version: 'forged-v2' }),
      redigest({ ...receipt, createdAt: '   ' }),
      redigest({ ...receipt, query: null }),
      redigest({ ...receipt, query: 123 }),
      redigest({ ...receipt, returned: '' }),
      redigest({ ...receipt, returned: null }),
      redigest({
        ...receipt,
        returned: [
          {
            objectId: receipt.returned[0].objectId,
            start: null,
            end: null,
          },
        ],
      }),
    ];
    for (const payload of invalidPayloads) {
      await writeFile(receiptPath, JSON.stringify(payload));
      await assert.rejects(
        service.verifyReceipt(receiptId),
        (error) =>
          error instanceof KnoloPluginError && error.code === 'IMAGE_INVALID'
      );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
