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

async function writeMount(root, id, texts, mountPolicy = policy) {
  const image = createKnowledgeImageV5({
    policy: mountPolicy,
    objects: texts.map((text) => ({
      kind: 'chunk',
      bytes: encoder.encode(text),
      meta: {},
    })),
  });
  const imagePath = path.join(root, `${id}.v5`);
  const policyPath = path.join(root, `${id}.json`);
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(mountPolicy));
  return {
    id,
    path: imagePath,
    sha256: createHash('sha256').update(image.bytes).digest('hex'),
    stateRoot: image.stateRoot,
    policyPath,
    agents: [caller.agentId],
    principal,
  };
}

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-receipt-'));
  const mount = await writeMount(root, 'support', [
    'Annual enterprise refunds are available within 30 days.',
    'Payroll exports are restricted to finance admins.',
  ]);
  const service = await KnoloOpenClawService.create({
    mounts: [mount],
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

test('search reuses the query across interleaved aliases but issues separate replayable receipts', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-alias-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const auditDir = path.join(root, 'audit');
  const guide = await writeMount(
    root,
    'guide',
    ['Annual guide to public parks.'],
    {
      version: 1,
      default: 'allow',
      rules: [],
    }
  );
  const routes = await writeMount(root, 'routes', ['Annual routes by bus.']);
  const mirror = { ...guide, id: 'mirror', principal: 'openclaw:visitor' };
  const mounts = [guide, routes, mirror];
  const service = await KnoloOpenClawService.create({ mounts, auditDir });

  // Count only reads of the second alias's original image, not Core's internal copies.
  const { image } = service.readAuthorizedMount(mirror.id, caller);
  const bytes = image.bytes;
  let reads = 0;
  Object.defineProperty(image, 'bytes', {
    get() {
      reads++;
      return bytes;
    },
  });
  const readsPerSearch = [];
  for (const [query, matches] of [
    ['annual routes', ['partial', 'all', 'partial']],
    ['annual OR routes', ['any', 'any', 'any']],
    ['winter trains', ['none', 'none', 'none']],
  ]) {
    reads = 0;
    const { hits, receipts } = await service.search({ query }, caller);
    readsPerSearch.push(reads);
    assert.deepEqual(
      receipts.map((r) => r.match),
      matches
    );
    assert.equal(new Set(receipts.map((r) => r.receiptId)).size, mounts.length);
    assert.equal(receipts[0].resultRoot, receipts[2].resultRoot);
    assert.deepEqual(
      hits.map((hit) => hit.imageId),
      matches[0] === 'none' ? [] : mounts.map((mount) => mount.id)
    );
    for (const [i, { imageId, receiptId }] of receipts.entries()) {
      const saved = JSON.parse(
        await readFile(path.join(auditDir, `${receiptId}.json`), 'utf8')
      );
      assert.equal(imageId, mounts[i].id);
      assert.equal(saved.imageId, imageId);
      assert.equal(saved.authorization.principal, mounts[i].principal);
      assert.deepEqual(
        saved.returned,
        hits
          .filter((hit) => hit.receiptId === receiptId)
          .map(({ objectId, start, end }) => ({ objectId, start, end }))
      );
      await service.verifyReceipt(receiptId);
    }
  }
  // Each alias still replays its own policy; only the first runs the search.
  assert.deepEqual(readsPerSearch, [1, 1, 1]);
});

test('search still checks the principal of a later alias', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-alias-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const guide = await writeMount(root, 'guide', ['Annual park guide.']);
  const service = await KnoloOpenClawService.create({
    mounts: [guide, { ...guide, id: 'mirror', principal: 'openclaw:visitor' }],
    auditDir: path.join(root, 'audit'),
  });
  await assert.rejects(service.search({ query: 'annual' }, caller), {
    code: 'ACCESS_DENIED',
    message: 'Knolo policy denies query access to image mirror.',
  });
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
