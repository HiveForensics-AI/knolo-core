import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function redigest(receipt) {
  const { recordDigest: _recordDigest, ...body } = receipt;
  return {
    ...body,
    recordDigest: digestDomain('openclaw-query-receipt', canonicalCbor(body)),
  };
}

async function createFixture(options = {}) {
  const image = createKnowledgeImageV5({
    actor: 'tools-hardening-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'Annual enterprise refunds are available within 30 days.'
        ),
        meta: { path: 'policy/refunds.md' },
      },
    ],
  });
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-harden-'));
  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  const auditDir = path.join(root, 'audit');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const mount = {
    id: 'support',
    path: imagePath,
    sha256: sha256(image.bytes),
    stateRoot: image.stateRoot,
    policyPath,
    agents: ['support-agent'],
    principal,
    ...(options.kite ? { kite: true } : {}),
  };
  const service = await KnoloOpenClawService.create({
    mounts: [mount],
    auditDir,
    ...(options.maxAuditBytes !== undefined
      ? { maxAuditBytes: options.maxAuditBytes }
      : {}),
  });
  return { root, image, imagePath, policyPath, auditDir, mount, service };
}

test('loadMount bounds policy file size, requires regular files, and enforces fatal UTF-8', async (t) => {
  const { root, image, imagePath, mount } = await createFixture();
  t.after(() => rm(root, { recursive: true, force: true }));

  const bigPolicyPath = path.join(root, 'big-policy.json');
  await writeFile(bigPolicyPath, Buffer.alloc(1024 * 1024 + 1, 0x20));
  await assert.rejects(
    KnoloOpenClawService.create({
      mounts: [{ ...mount, policyPath: bigPolicyPath }],
      auditDir: path.join(root, 'audit-big'),
    }),
    (error) =>
      error instanceof KnoloPluginError &&
      error.code === 'IMAGE_INVALID' &&
      /exceeds 1048576 bytes/.test(error.message)
  );

  const dirPolicyPath = path.join(root, 'policy-dir');
  await mkdir(dirPolicyPath);
  await assert.rejects(
    KnoloOpenClawService.create({
      mounts: [{ ...mount, policyPath: dirPolicyPath }],
      auditDir: path.join(root, 'audit-dir'),
    }),
    (error) =>
      error instanceof KnoloPluginError &&
      error.code === 'IMAGE_INVALID' &&
      /must be a regular file/.test(error.message)
  );

  const badUtf8PolicyPath = path.join(root, 'bad-utf8-policy.json');
  await writeFile(
    badUtf8PolicyPath,
    Buffer.concat([
      Buffer.from('{"version":1,"default":"deny","rules":[],"note":"'),
      Buffer.from([0xff, 0xfe]),
      Buffer.from('"}'),
    ])
  );
  await assert.rejects(
    KnoloOpenClawService.create({
      mounts: [{ ...mount, policyPath: badUtf8PolicyPath }],
      auditDir: path.join(root, 'audit-utf8'),
    }),
    (error) =>
      error instanceof KnoloPluginError &&
      error.code === 'IMAGE_INVALID' &&
      /not valid UTF-8/.test(error.message)
  );

  // Valid UTF-8 BOM policy file still mounts cleanly.
  const bomPolicyPath = path.join(root, 'bom-policy.json');
  await writeFile(
    bomPolicyPath,
    Buffer.concat([
      Buffer.from([0xef, 0xbb, 0xbf]),
      Buffer.from(JSON.stringify(policy), 'utf8'),
    ])
  );
  const bomService = await KnoloOpenClawService.create({
    mounts: [
      {
        ...mount,
        path: imagePath,
        stateRoot: image.stateRoot,
        policyPath: bomPolicyPath,
      },
    ],
    auditDir: path.join(root, 'audit-bom'),
  });
  assert.equal(bomService.status(caller).length, 1);
});

test('verifyReceipt enforces regular files, audit size cap, fatal UTF-8, and valid caller metadata', async (t) => {
  const { root, auditDir, service } = await createFixture({
    maxAuditBytes: 16 * 1024,
  });
  t.after(() => rm(root, { recursive: true, force: true }));

  const searchResult = await service.search(
    { query: 'enterprise refunds' },
    caller
  );
  const receiptId = searchResult.receipts[0].receiptId;
  const receiptPath = path.join(auditDir, `${receiptId}.json`);
  const receipt = JSON.parse(await readFile(receiptPath, 'utf8'));

  // Missing receipt still reports NOT_FOUND.
  await assert.rejects(
    service.verifyReceipt('qr_000000000000000000000000'),
    (error) => error instanceof KnoloPluginError && error.code === 'NOT_FOUND'
  );

  // Non-string receiptId fails closed with QUERY_INVALID.
  await assert.rejects(
    service.verifyReceipt(null),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );

  // Directory at receipt path fails with IMAGE_INVALID.
  const dirReceiptId = 'qr_111111111111111111111111';
  await mkdir(path.join(auditDir, `${dirReceiptId}.json`));
  await assert.rejects(
    service.verifyReceipt(dirReceiptId),
    (error) =>
      error instanceof KnoloPluginError &&
      error.code === 'IMAGE_INVALID' &&
      /must be a regular file/.test(error.message)
  );

  // Oversized receipt fails with IMAGE_INVALID before parsing.
  const bigReceiptId = 'qr_222222222222222222222222';
  await writeFile(
    path.join(auditDir, `${bigReceiptId}.json`),
    Buffer.alloc(16 * 1024 + 1, 0x20)
  );
  await assert.rejects(
    service.verifyReceipt(bigReceiptId),
    (error) =>
      error instanceof KnoloPluginError &&
      error.code === 'IMAGE_INVALID' &&
      /exceeds 16384 bytes/.test(error.message)
  );

  // Invalid UTF-8 bytes in receipt fail fatally with IMAGE_INVALID (not NOT_FOUND).
  const badUtf8ReceiptId = 'qr_333333333333333333333333';
  await writeFile(
    path.join(auditDir, `${badUtf8ReceiptId}.json`),
    Buffer.from([0x7b, 0x22, 0xff, 0x22, 0x3a, 0x31, 0x7d])
  );
  await assert.rejects(
    service.verifyReceipt(badUtf8ReceiptId),
    (error) =>
      error instanceof KnoloPluginError &&
      error.code === 'IMAGE_INVALID' &&
      /not valid UTF-8/.test(error.message)
  );

  // Forged re-digested receipts with malformed caller objects must fail closed.
  const invalidCallers = [
    null,
    [],
    'support-agent',
    {},
    { agentId: '' },
    { agentId: '   ' },
    { agentId: 123 },
    { agentId: 'support-agent', runId: '' },
    { agentId: 'support-agent', runId: 42 },
    { agentId: 'support-agent', sessionId: '' },
    { agentId: 'support-agent', sessionId: 99 },
  ];
  for (const badCaller of invalidCallers) {
    await writeFile(
      receiptPath,
      JSON.stringify(redigest({ ...receipt, caller: badCaller }))
    );
    await assert.rejects(
      service.verifyReceipt(receiptId),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'IMAGE_INVALID' &&
        /envelope is invalid/.test(error.message),
      `caller ${JSON.stringify(badCaller)} must be rejected`
    );
  }

  // Valid receipt with omitted optional caller fields still verifies.
  await writeFile(
    receiptPath,
    JSON.stringify(
      redigest({ ...receipt, caller: { agentId: 'support-agent' } })
    )
  );
  await service.verifyReceipt(receiptId);
});

test('get validates objectId and uses a structured query plan instead of EQL interpolation', async (t) => {
  const { root, image, service } = await createFixture();
  t.after(() => rm(root, { recursive: true, force: true }));

  await assert.rejects(
    service.get(null, caller),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );
  await assert.rejects(
    service.search(null, caller),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );

  for (const badObjectId of [null, undefined, 123, '', {}]) {
    await assert.rejects(
      service.get(
        {
          imageId: 'support',
          objectId: badObjectId,
          stateRoot: image.stateRoot,
        },
        caller
      ),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'QUERY_INVALID' &&
        /objectId must be a non-empty string/.test(error.message)
    );
  }

  // Characters that would break EQL string interpolation return NOT_FOUND cleanly.
  await assert.rejects(
    service.get(
      {
        imageId: 'support',
        objectId: 'bad"\\id\nLIMIT 99',
        stateRoot: image.stateRoot,
      },
      caller
    ),
    (error) => error instanceof KnoloPluginError && error.code === 'NOT_FOUND'
  );

  // Valid objectId lookup continues to return exact object content.
  const fetched = await service.get(
    {
      imageId: 'support',
      objectId: image.objects[0].id,
      stateRoot: image.stateRoot,
    },
    caller
  );
  assert.equal(fetched.objectId, image.objects[0].id);
  assert.match(fetched.content, /Annual enterprise refunds/);
});

test('normalizeConfig rejects non-string pins/paths, NUL bytes, and inherited mount properties', async (t) => {
  const { root, mount } = await createFixture();
  t.after(() => rm(root, { recursive: true, force: true }));

  const auditDir = path.join(root, 'audit-cfg');

  await assert.rejects(
    KnoloOpenClawService.create({
      mounts: [mount],
      auditDir: `${auditDir}\0evil`,
    }),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'AUDIT_UNAVAILABLE'
  );

  const badMounts = [
    { ...mount, path: 123 },
    { ...mount, path: `${mount.path}\0` },
    { ...mount, policyPath: {} },
    { ...mount, policyPath: `${mount.policyPath}\0` },
    { ...mount, sha256: { toString: () => mount.sha256 } },
    { ...mount, stateRoot: { toString: () => mount.stateRoot } },
    { ...mount, sourceDigest: { toString: () => 'a'.repeat(64) } },
    { ...mount, sourceRoots: [`${root}\0bad`] },
    Object.assign(Object.create({ id: 'support', path: mount.path }), {
      sha256: mount.sha256,
      stateRoot: mount.stateRoot,
      policyPath: mount.policyPath,
      agents: ['support-agent'],
      principal,
    }),
  ];
  for (const badMount of badMounts) {
    await assert.rejects(
      KnoloOpenClawService.create({
        mounts: [badMount],
        auditDir,
      }),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'IMAGE_INVALID'
    );
  }
});

test('KITE methods validate request shape/options and evidenceReceiptDigest preserves own __proto__ keys', async (t) => {
  const { root, image, mount, service } = await createFixture({ kite: true });
  t.after(() => rm(root, { recursive: true, force: true }));

  const baseKite = {
    mountId: 'support',
    contract: { id: 'c1' },
    rules: [],
  };

  for (const badRequest of [
    null,
    [],
    { mountId: 'support', rules: [] },
    { mountId: 'support', contract: {} },
    { ...baseKite, question: 123 },
    { ...baseKite, question: {} },
    { ...baseKite, asOf: 123 },
    { ...baseKite, asOf: {} },
  ]) {
    await assert.rejects(
      service.evaluateKite(badRequest, caller),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );
  }

  await assert.rejects(
    service.verifyKite(null, caller),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );
  await assert.rejects(
    service.verifyKite({ ...baseKite }, caller),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );

  // Own "__proto__" key inside outcome.roots must remain part of the canonical
  // JSON digest rather than mutating Object.prototype and disappearing.
  const rootsWithProto = JSON.parse('{"__proto__":"sha256-proto","a":"1"}');
  const rootsWithoutProto = JSON.parse('{"a":"1"}');
  const receiptWithProto = await service.writeEvidenceReceipt({
    imageId: mount.id,
    byteSha256: mount.sha256,
    stateRoot: image.stateRoot,
    caller,
    tool: 'knolo_kar_verify',
    graphSha256: null,
    outcome: { ok: true, roots: rootsWithProto },
  });
  const receiptWithoutProto = await service.writeEvidenceReceipt({
    imageId: mount.id,
    byteSha256: mount.sha256,
    stateRoot: image.stateRoot,
    caller,
    tool: 'knolo_kar_verify',
    graphSha256: null,
    outcome: { ok: true, roots: rootsWithoutProto },
  });
  const expectedRoots = Object.create(null);
  expectedRoots['__proto__'] = 'sha256-proto';
  expectedRoots.a = '1';
  const expectedWithProto = createHash('sha256')
    .update(
      JSON.stringify({
        byteSha256: receiptWithProto.byteSha256,
        caller: receiptWithProto.caller,
        createdAt: receiptWithProto.createdAt,
        graphSha256: receiptWithProto.graphSha256,
        imageId: receiptWithProto.imageId,
        outcome: {
          ok: true,
          roots: expectedRoots,
        },
        receiptId: receiptWithProto.receiptId,
        stateRoot: receiptWithProto.stateRoot,
        tool: receiptWithProto.tool,
        version: receiptWithProto.version,
      })
    )
    .digest('hex');
  assert.equal(receiptWithProto.recordDigest, expectedWithProto);
  assert.notEqual(
    receiptWithProto.recordDigest,
    receiptWithoutProto.recordDigest
  );

  // isPlainRecord must reject null-prototype objects and built-in objects,
  // including prototype-stripped or prototype-reassigned Errors.
  const nullProtoRequest = Object.assign(Object.create(null), {
    query: 'alpha',
  });
  const strippedError = Object.setPrototypeOf(new Error('boom'), null);
  Object.assign(strippedError, { query: 'alpha' });
  const reassignedError = Object.setPrototypeOf(
    new Error('boom'),
    Object.prototype
  );
  Object.assign(reassignedError, { query: 'alpha' });
  const spoofedTagError = Object.setPrototypeOf(
    new Error('boom'),
    Object.prototype
  );
  Object.defineProperty(spoofedTagError, Symbol.toStringTag, {
    value: 'Object',
  });
  Object.assign(spoofedTagError, { query: 'alpha' });

  for (const badRequest of [
    nullProtoRequest,
    new Error('boom'),
    strippedError,
    reassignedError,
    spoofedTagError,
    new Date(),
    new RegExp('alpha'),
    new Map(),
    new Set(),
    new Uint8Array(4),
  ]) {
    await assert.rejects(
      service.search(badRequest, caller),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );
  }
});
