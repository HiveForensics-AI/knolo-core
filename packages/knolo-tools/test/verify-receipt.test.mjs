import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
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
const excerptOptions = { caller, includeExcerpts: true };

async function fixture(maxExcerptBytes) {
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
      { kind: 'chunk', bytes: encoder.encode('Café €5 vouchers.'), meta: {} },
    ],
  });
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-receipt-'));
  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const config = {
    maxExcerptBytes,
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
  const service = await KnoloOpenClawService.create(config);
  return { root, service, config };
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
  return { receiptId, receiptPath, receipt, hits: result.hits };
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

test('verifyReceipt can return the recorded query excerpts after a restart with a larger limit', async () => {
  const { root, service, config } = await fixture(10);
  try {
    const { hits, receipts } = await service.search(
      { query: 'annual OR payroll' },
      caller
    );
    const { receiptId } = receipts[0];
    const expected = hits.map(({ objectId, start, end, excerpt }) => ({
      objectId,
      start,
      end,
      excerpt,
    }));
    assert.deepEqual(expected.map((hit) => hit.excerpt).sort(), [
      'Annual ent',
      'Payroll ex',
    ]);

    const restarted = await KnoloOpenClawService.create({
      ...config,
      maxExcerptBytes: 64,
    });
    assert.equal(await restarted.verifyReceipt(receiptId), undefined);
    assert.deepEqual(
      await restarted.verifyReceipt(receiptId, excerptOptions),
      expected
    );
    assert.deepEqual(await readdir(config.auditDir), [`${receiptId}.json`]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('receipt excerpts keep the recorded UTF-8 boundary when the search cap splits €', async (t) => {
  const { root, service, config } = await fixture(7);
  t.after(() => rm(root, { recursive: true, force: true }));
  const { receiptId, receipt, hits } = await searchAndRead(
    root,
    service,
    'café'
  );
  const span = { objectId: hits[0].objectId, start: 0, end: 6 };
  assert.equal(hits[0].excerpt, 'Café ');
  assert.deepEqual(receipt.returned, [span]);

  const restarted = await KnoloOpenClawService.create({
    ...config,
    maxExcerptBytes: 64,
  });
  assert.deepEqual(await restarted.verifyReceipt(receiptId, excerptOptions), [
    { ...span, excerpt: 'Café ' },
  ]);
});

test('receipt excerpts reject an edited audit range before returning text', async (t) => {
  const { root, service } = await fixture(10);
  t.after(() => rm(root, { recursive: true, force: true }));
  const { receiptId, receiptPath, receipt } = await searchAndRead(
    root,
    service,
    'annual OR payroll'
  );
  const original = await service.verifyReceipt(receiptId, excerptOptions);
  assert.equal(original.length, 2);
  receipt.returned[1].end -= 1;
  await writeFile(receiptPath, JSON.stringify(receipt));
  await assert.rejects(service.verifyReceipt(receiptId, excerptOptions), {
    code: 'IMAGE_INVALID',
    message: /receipt digest mismatch/,
  });
});

test('receipt excerpts require the original agent and current mount access', async (t) => {
  const { root, service, config } = await fixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  const { receiptId } = await searchAndRead(root, service, 'refunds');
  const [mount] = config.mounts;
  const other = { agentId: 'other-agent' };
  await service.reload({
    ...config,
    mounts: [{ ...mount, agents: [caller.agentId, other.agentId] }],
  });
  for (const reader of [undefined, other]) {
    await assert.rejects(
      service.verifyReceipt(receiptId, {
        caller: reader,
        includeExcerpts: true,
      }),
      { code: 'ACCESS_DENIED' }
    );
  }
  await service.reload({
    ...config,
    mounts: [{ ...mount, agents: [other.agentId] }],
  });
  await assert.rejects(service.verifyReceipt(receiptId, excerptOptions), {
    code: 'ACCESS_DENIED',
  });
  assert.equal(await service.verifyReceipt(receiptId), undefined);
});

test('receipt excerpts check query permission even for an empty result', async (t) => {
  const { root, service, config } = await fixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  const { receiptId } = await searchAndRead(root, service, 'zebra');
  assert.deepEqual(await service.verifyReceipt(receiptId, excerptOptions), []);
  await service.reload({
    ...config,
    mounts: [{ ...config.mounts[0], principal: 'openclaw:other' }],
  });
  await assert.rejects(service.verifyReceipt(receiptId, excerptOptions), {
    code: 'ACCESS_DENIED',
  });
});

test('receipt excerpts reject changed image bytes and a repinned mount', async (t) => {
  const { root, service, config } = await fixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  const { receiptId } = await searchAndRead(root, service, 'refunds');
  const [mount] = config.mounts;
  const replacement = createKnowledgeImageV5({
    policy,
    objects: [
      { kind: 'chunk', bytes: encoder.encode('Updated refunds.'), meta: {} },
    ],
  });
  await writeFile(mount.path, replacement.bytes);
  await assert.rejects(service.verifyReceipt(receiptId, excerptOptions), {
    code: 'IMAGE_INVALID',
  });
  await service.reload({
    ...config,
    mounts: [
      {
        ...mount,
        sha256: createHash('sha256').update(replacement.bytes).digest('hex'),
        stateRoot: replacement.stateRoot,
      },
    ],
  });
  await assert.rejects(service.verifyReceipt(receiptId, excerptOptions), {
    code: 'STATE_ROOT_MISMATCH',
  });
});

test('receipt excerpts never silently shorten the recorded result', async (t) => {
  const { root, service, config } = await fixture(10);
  t.after(() => rm(root, { recursive: true, force: true }));
  const { receiptId } = await searchAndRead(root, service, 'annual OR payroll');
  for (const limit of [{ maxExcerptBytes: 9 }, { maxHits: 1 }]) {
    await service.reload({ ...config, ...limit });
    assert.equal(await service.verifyReceipt(receiptId), undefined);
    await assert.rejects(service.verifyReceipt(receiptId, excerptOptions), {
      code: 'QUERY_INVALID',
    });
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
