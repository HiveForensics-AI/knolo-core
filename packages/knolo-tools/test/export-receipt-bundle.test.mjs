import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  createKnowledgeImageV5,
  verifyKnoloReceiptBundleV1,
} from '@knolo/core';

import {
  KNOLO_RECEIPT_BUNDLE_VERSION,
  KnoloOpenClawService,
  KnoloPluginError,
  buildReceiptBundle,
  citeReceiptBundle,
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

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function fixture(t) {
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
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-bundle-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const auditDir = path.join(root, 'audit');
  const service = await KnoloOpenClawService.create({
    mounts: [
      {
        id: 'support',
        path: imagePath,
        sha256: sha256(image.bytes),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['support-agent'],
        principal,
      },
    ],
    auditDir,
  });
  return { root, image, imagePath, auditDir, service };
}

async function searchReceipt(service, query = 'enterprise refunds') {
  const result = await service.search({ query }, caller);
  return result.receipts[0].receiptId;
}

async function evidenceReceipt(service, image) {
  const record = await service.writeEvidenceReceipt({
    imageId: 'support',
    byteSha256: sha256(image.bytes),
    stateRoot: image.stateRoot,
    caller,
    tool: 'knolo_kar_verify',
    graphSha256: null,
    outcome: { ok: true },
  });
  return record.receiptId;
}

test('exportReceiptBundle returns a bundle, report and answer that verify', async (t) => {
  const { image, service } = await fixture(t);
  const receiptId = await searchReceipt(service);
  const exported = await service.exportReceiptBundle(receiptId, caller);

  assert.equal(exported.bundle.version, KNOLO_RECEIPT_BUNDLE_VERSION);
  assert.equal(exported.bundle.type, 'openclaw-knolo-query-v1');
  assert.equal(exported.bundle.principal, principal);
  assert.equal(exported.bundle.redacted, null);
  assert.deepEqual(exported.bundle.pack, {
    byteSha256: sha256(image.bytes),
    stateRoot: image.stateRoot,
  });
  assert.equal(exported.bundle.receipt.receiptId, receiptId);
  assert.equal(exported.bundle.receipt.caller.agentId, caller.agentId);

  const report = verifyKnoloReceiptBundleV1(exported.bundle, image.bytes);
  assert.deepEqual(exported.report, report);
  assert.equal(report.ok, true);
  assert.equal(report.integrity, 'record-and-replay');
  assert.equal(report.decision, 'allow');
  assert.equal(report.redactedCaller, false);

  const raw = encoder.encode(exported.serialized);
  assert.equal(exported.answer.bundleSha256, `sha256-${sha256(raw)}`);
  assert.deepEqual(
    exported.answer,
    citeReceiptBundle(exported.bundle, image.bytes, raw).answer
  );
  assert.deepEqual(JSON.parse(exported.serialized), exported.bundle);
});

test('exportReceiptBundle --redact drops the caller and replay still verifies', async (t) => {
  const { image, service } = await fixture(t);
  const receiptId = await searchReceipt(service);
  const exported = await service.exportReceiptBundle(receiptId, caller, {
    redact: true,
  });

  assert.deepEqual(exported.bundle.redacted, { caller: true });
  assert.equal('caller' in exported.bundle.receipt, false);
  assert.equal('recordDigest' in exported.bundle.receipt, false);
  assert.match(exported.bundle.receipt.query, /enterprise refunds/);
  const report = verifyKnoloReceiptBundleV1(exported.bundle, image.bytes);
  assert.equal(report.redactedCaller, true);
  assert.equal(exported.report.redactedCaller, true);
  assert.equal(report.decision, 'allow');
});

test('exportReceiptBundle accepts a pack reference in publisher/slug@version form', async (t) => {
  const { service } = await fixture(t);
  const receiptId = await searchReceipt(service);
  const exported = await service.exportReceiptBundle(receiptId, caller, {
    reference: 'hiveforensicsai/refund-notes@1.0.0',
  });
  assert.equal(
    exported.bundle.pack.reference,
    'hiveforensicsai/refund-notes@1.0.0'
  );
  assert.equal(
    exported.answer.pack.reference,
    'hiveforensicsai/refund-notes@1.0.0'
  );
  await assert.rejects(
    () =>
      service.exportReceiptBundle(receiptId, caller, {
        reference: 'https://example.test/pack.v5',
      }),
    (error) =>
      error instanceof KnoloPluginError &&
      error.code === 'IMAGE_INVALID' &&
      /publisher\/slug@version/.test(error.message)
  );
});

test('exportReceiptBundle exports an evidence receipt with the mount principal', async (t) => {
  const { image, service } = await fixture(t);
  const receiptId = await evidenceReceipt(service, image);
  const exported = await service.exportReceiptBundle(receiptId, caller);

  assert.equal(exported.bundle.type, 'knolo-mcp-evidence-receipt-v1');
  assert.equal(exported.bundle.principal, principal);
  const report = verifyKnoloReceiptBundleV1(exported.bundle, image.bytes);
  assert.equal(report.integrity, 'record-and-pins');
  assert.equal(report.tool, 'knolo_kar_verify');
  assert.equal(report.toolReplayed, false);
  assert.equal(exported.report.ok, true);

  const redacted = await service.exportReceiptBundle(receiptId, caller, {
    redact: true,
  });
  assert.equal('caller' in redacted.bundle.receipt, false);
  assert.equal(
    verifyKnoloReceiptBundleV1(redacted.bundle, image.bytes).redactedCaller,
    true
  );
});

test('exportReceiptBundle fails closed on a tampered audit record', async (t) => {
  const { auditDir, service } = await fixture(t);
  const receiptId = await searchReceipt(service);
  const recordPath = path.join(auditDir, `${receiptId}.json`);
  const record = JSON.parse(await readFile(recordPath, 'utf8'));
  record.queryResult.hits = [];
  await writeFile(recordPath, JSON.stringify(record));

  await assert.rejects(
    () => service.exportReceiptBundle(receiptId, caller),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'IMAGE_INVALID'
  );
});

test('exportReceiptBundle reports a missing receipt, a bad id and an unseen mount', async (t) => {
  const { service } = await fixture(t);
  const receiptId = await searchReceipt(service);

  await assert.rejects(
    () => service.exportReceiptBundle('qr_ffffffffffffffffffffffff', caller),
    (error) => error instanceof KnoloPluginError && error.code === 'NOT_FOUND'
  );
  await assert.rejects(
    () => service.exportReceiptBundle('../../etc/passwd', caller),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
  );
  await assert.rejects(
    () => service.exportReceiptBundle(receiptId, { agentId: 'other-agent' }),
    (error) =>
      error instanceof KnoloPluginError && error.code === 'ACCESS_DENIED'
  );
  await assert.rejects(
    () => service.exportReceiptBundle(receiptId, { agentId: '' }),
    (error) =>
      error instanceof KnoloPluginError &&
      error.code === 'ACCESS_DENIED' &&
      /trusted OpenClaw agent identity/.test(error.message)
  );
});

test('buildReceiptBundle follows the CLI export rules without reading files', async (t) => {
  const { auditDir, service } = await fixture(t);
  const receiptId = await searchReceipt(service);
  const record = JSON.parse(
    await readFile(path.join(auditDir, `${receiptId}.json`), 'utf8')
  );

  const bundle = buildReceiptBundle(record, { policy });
  assert.deepEqual(bundle.redacted, null);
  assert.equal(bundle.principal, principal);

  const redacted = buildReceiptBundle(record, { policy, redact: true });
  assert.equal('recordDigest' in redacted.receipt, false);
  assert.equal(record.recordDigest.startsWith('sha256-'), true);

  assert.throws(
    () => buildReceiptBundle(record, { policy, principal: 'someone-else' }),
    /principal does not match/
  );
  assert.throws(
    () => buildReceiptBundle(record, { policy: null }),
    /policy must be a JSON object/
  );
  assert.throws(
    () => buildReceiptBundle({ ...record, version: 'other' }, { policy }),
    /Unsupported receipt version/
  );
  assert.throws(
    () => buildReceiptBundle({ ...record, receiptId: 'qr_bad' }, { policy }),
    /Receipt id is invalid/
  );
  assert.throws(
    () => buildReceiptBundle({ ...record, authorization: {} }, { policy }),
    /no authorization principal/
  );
  assert.throws(
    () => buildReceiptBundle(record, { policy, redact: 'yes' }),
    /redact must be a boolean/
  );
  const evidence = await service.writeEvidenceReceipt({
    imageId: 'support',
    byteSha256: record.byteSha256,
    stateRoot: record.stateRoot,
    caller,
    tool: 'knolo_kar_verify',
    graphSha256: null,
    outcome: { ok: true },
  });
  assert.throws(
    () => buildReceiptBundle(evidence, { policy }),
    /needs a principal/
  );
});
