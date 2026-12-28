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

import {
  KNOLO_KITE_ARGUMENT_BYTES,
  KnoloOpenClawService,
  KnoloPluginError,
} from '../dist/index.js';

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

async function fixture(limits = {}) {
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
  const config = {
    ...limits,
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
  return { receiptId, receiptPath, receipt };
}

test('search limits UTF-8 bytes after query normalization', async (t) => {
  const { root, service } = await fixture({ maxQueryBytes: 9 });
  t.after(() => rm(root, { recursive: true, force: true }));
  const { receipt } = await searchAndRead(root, service, '  cafe\u0301  \t茶 ');
  assert.equal(receipt.query, 'café 茶');

  const encode = t.mock.method(TextEncoder.prototype, 'encode');
  await assert.rejects(service.search({ query: 'café 茶!' }, caller), {
    code: 'QUERY_INVALID',
    message: 'query exceeds 9 UTF-8 bytes.',
  });
  assert.equal(encode.mock.callCount(), 0);
});

for (const kind of ['query', 'evidence']) {
  test(`${kind} audit limit counts UTF-8 JSON plus the newline without encoding a copy`, async (t) => {
    const { root, service, config } = await fixture();
    t.after(() => rm(root, { recursive: true, force: true }));
    // IDs and timestamps have fixed widths; keep durationMs fixed too.
    if (kind === 'query') t.mock.method(Date, 'now', () => 0);
    const [mount] = config.mounts;
    const write = async () => {
      if (kind === 'query') {
        return (await searchAndRead(root, service, 'café')).receipt;
      }
      return service.writeEvidenceReceipt({
        imageId: mount.id,
        byteSha256: mount.sha256,
        stateRoot: mount.stateRoot,
        caller,
        tool: 'knolo_kite_evaluate',
        graphSha256: null,
        outcome: { status: 'café' },
      });
    };
    const sample = await write();
    const maxAuditBytes = encoder.encode(`${JSON.stringify(sample)}\n`).length;
    await service.reload({ ...config, maxAuditBytes });
    const encode = t.mock.method(TextEncoder.prototype, 'encode');
    const receipt = await write();
    encode.mock.restore();
    const wire = `${JSON.stringify(receipt)}\n`;
    const file = path.join(config.auditDir, `${receipt.receiptId}.json`);
    const bytes = await readFile(file);
    assert.equal(bytes.length, maxAuditBytes);
    assert.equal(bytes.toString('utf8'), wire);

    await service.reload({ ...config, maxAuditBytes: maxAuditBytes - 1 });
    await assert.rejects(write, {
      code: 'AUDIT_UNAVAILABLE',
      message: /receipt exceeds configured maxAuditBytes/,
    });
    assert.deepEqual(await readFile(file), bytes);
    assert.ok(!encode.mock.calls.some((call) => call.arguments[0] === wire));
  });
}

test('KITE counts JSON quotes and raw text in UTF-8 bytes without encoding', async (t) => {
  const { root, service } = await fixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  const question = 'é'.repeat(KNOLO_KITE_ARGUMENT_BYTES / 2);
  const contract = question.slice(1); // Leave two bytes for JSON quotes.
  const request = { mountId: 'support', rules: [], contract, question };
  const encode = t.mock.method(TextEncoder.prototype, 'encode');
  // At the exact limit both arguments pass sizing and reach the mount check.
  await assert.rejects(service.evaluateKite(request, caller), {
    code: 'IMAGE_UNAVAILABLE',
    message: /no KITE opt-in/,
  });
  for (const field of ['contract', 'question']) {
    const over = { ...request, [field]: request[field] + 'x' };
    await assert.rejects(service.evaluateKite(over, caller), {
      code: 'QUERY_INVALID',
      message: `${field} exceeds ${KNOLO_KITE_ARGUMENT_BYTES} UTF-8 bytes.`,
    });
  }
  assert.equal(encode.mock.callCount(), 0);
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
