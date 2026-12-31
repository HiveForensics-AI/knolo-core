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

function writeEvidence(service, overrides = {}) {
  const { id, byteSha256, stateRoot } = service.readAuthorizedMount(
    'support',
    caller
  );
  return service.writeEvidenceReceipt({
    imageId: id,
    byteSha256,
    stateRoot,
    caller,
    tool: 'knolo_kar_verify',
    graphSha256: null,
    outcome: { ok: false, code: 'MISMATCH' },
    ...overrides,
  });
}

test('readEvidenceReceipt returns a stored outcome by ID and rejects edits', async () => {
  const { root, service } = await fixture();
  try {
    const receipt = await writeEvidence(service);
    const { receiptId } = receipt;
    const receiptPath = path.join(root, 'audit', `${receiptId}.json`);
    assert.deepEqual(JSON.parse(await readFile(receiptPath, 'utf8')), receipt);
    await assert.rejects(service.verifyReceipt(receiptId), {
      code: 'QUERY_INVALID',
    });
    assert.deepEqual(
      await service.readEvidenceReceipt(receiptId, caller),
      receipt
    );

    await writeFile(
      receiptPath,
      JSON.stringify({ ...receipt, outcome: { ok: true } })
    );
    await assert.rejects(service.readEvidenceReceipt(receiptId, caller), {
      code: 'IMAGE_INVALID',
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('readEvidenceReceipt requires the original agent, mount access and query permission', async (t) => {
  const { root, service, config } = await fixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  const { receiptId } = await writeEvidence(service);
  const mount = config.mounts[0];
  mount.agents.push('other');
  await service.reload(config);
  for (const denied of [
    undefined,
    { agentId: 'other' },
    { agentId: 'outsider' },
  ]) {
    await assert.rejects(service.readEvidenceReceipt(receiptId, denied), {
      code: 'ACCESS_DENIED',
    });
  }
  mount.agents = ['other'];
  await service.reload(config);
  await assert.rejects(service.readEvidenceReceipt(receiptId, caller), {
    code: 'ACCESS_DENIED',
  });
  mount.agents = [caller.agentId];
  mount.principal = 'openclaw:unlisted';
  await service.reload(config);
  await assert.rejects(service.readEvidenceReceipt(receiptId, caller), {
    code: 'ACCESS_DENIED',
  });
});

test('readEvidenceReceipt checks the ID and stored envelope before returning a record', async (t) => {
  const { root, service, config } = await fixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  const receipt = await writeEvidence(service, {
    graphSha256: 'a'.repeat(64),
    outcome: { ok: true, roots: { result: 'sha256-' + 'b'.repeat(64) } },
  });
  const { receiptId } = receipt;
  const file = path.join(config.auditDir, `${receiptId}.json`);
  for (const id of [
    `../${receiptId}`,
    receiptId.replace('er_', 'qr_'),
    [receiptId],
  ]) {
    await assert.rejects(service.readEvidenceReceipt(id, caller), {
      code: 'QUERY_INVALID',
    });
  }
  const otherId = 'er_ffffffffffffffffffffffff';
  await assert.rejects(service.readEvidenceReceipt(otherId, caller), {
    code: 'NOT_FOUND',
  });
  await writeFile(
    path.join(config.auditDir, `${otherId}.json`),
    JSON.stringify(receipt)
  );
  await assert.rejects(service.readEvidenceReceipt(otherId, caller), {
    code: 'IMAGE_INVALID',
  });
  for (const change of [
    { version: 'unknown' },
    { caller: null },
    { tool: 'unknown' },
    { graphSha256: 'invalid' },
    { outcome: { ok: 'true' } },
    { outcome: { roots: { result: 1 } } },
  ]) {
    await writeFile(file, JSON.stringify({ ...receipt, ...change }));
    await assert.rejects(service.readEvidenceReceipt(receiptId, caller), {
      code: 'IMAGE_INVALID',
      message: /envelope/,
    });
  }
  await writeFile(file, `\uFEFF${JSON.stringify(receipt)}\r\n`);
  const reopened = await KnoloOpenClawService.create(config);
  assert.deepEqual(
    await reopened.readEvidenceReceipt(receiptId, caller),
    receipt
  );
});

test('readEvidenceReceipt rejects oversized records and invalid UTF-8', async (t) => {
  const { root, service, config } = await fixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  const { receiptId } = await writeEvidence(service, {
    outcome: { status: 'result-\uFFFD' },
  });
  const file = path.join(config.auditDir, `${receiptId}.json`);
  const bytes = await readFile(file);
  await service.reload({ ...config, maxAuditBytes: bytes.length - 1 });
  await assert.rejects(service.readEvidenceReceipt(receiptId, caller), {
    code: 'IMAGE_INVALID',
  });
  await service.reload({ ...config, maxAuditBytes: bytes.length });
  await service.readEvidenceReceipt(receiptId, caller);
  const offset = bytes.indexOf('\uFFFD');
  assert.ok(offset >= 0);
  await writeFile(
    file,
    Buffer.concat([
      bytes.subarray(0, offset),
      Buffer.from([0xff]),
      bytes.subarray(offset + 3),
    ])
  );
  await assert.rejects(service.readEvidenceReceipt(receiptId, caller), {
    code: 'IMAGE_INVALID',
  });
});

test('readEvidenceReceipt rechecks the image and policy files and both recorded pins', async (t) => {
  const { root, service, config } = await fixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  const { receiptId } = await writeEvidence(service);
  const wrongBytes = await writeEvidence(service, {
    byteSha256: '0'.repeat(64),
  });
  await assert.rejects(
    service.readEvidenceReceipt(wrongBytes.receiptId, caller),
    {
      code: 'IMAGE_INVALID',
      message: /byte digest/,
    }
  );
  const mount = config.mounts[0];
  await writeFile(
    mount.policyPath,
    JSON.stringify({ ...policy, default: 'allow' })
  );
  await assert.rejects(service.readEvidenceReceipt(receiptId, caller), {
    code: 'IMAGE_INVALID',
  });
  await writeFile(mount.policyPath, JSON.stringify(policy));
  const replacement = createKnowledgeImageV5({
    policy,
    objects: [
      { kind: 'chunk', bytes: encoder.encode('Updated refunds.'), meta: {} },
    ],
  });
  await writeFile(mount.path, replacement.bytes);
  await assert.rejects(service.readEvidenceReceipt(receiptId, caller), {
    code: 'IMAGE_INVALID',
  });
  mount.sha256 = createHash('sha256').update(replacement.bytes).digest('hex');
  mount.stateRoot = replacement.stateRoot;
  await service.reload(config);
  await assert.rejects(service.readEvidenceReceipt(receiptId, caller), {
    code: 'STATE_ROOT_MISMATCH',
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
