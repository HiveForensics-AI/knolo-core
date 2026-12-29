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
import { KNOLO_VERIFIED_ANSWER_VERSION } from '@knolo/tools';

import { createKnoloLangGraph } from './graph.mjs';

const allowPolicy = {
  version: 1,
  default: 'deny',
  rules: [
    {
      effect: 'allow',
      action: 'query',
      principal: 'langgraph:reader',
      kind: 'chunk',
    },
    {
      effect: 'allow',
      action: 'read',
      principal: 'langgraph:reader',
      kind: 'chunk',
    },
  ],
};

function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function setupFixture(t) {
  const workDir = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-langgraph-smoke-')
  );
  t.after(() => rm(workDir, { recursive: true, force: true }));

  const image = createKnowledgeImageV5({
    actor: 'langgraph-smoke',
    policy: allowPolicy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'Annual enterprise refunds require finance director sign-off within 14 calendar days.'
        ),
        meta: { path: 'policies/refunds.md' },
      },
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'Quarterly security audits rotate all service signing keys every 90 days.'
        ),
        meta: { path: 'policies/security.md' },
      },
    ],
  });

  const imagePath = path.join(workDir, 'pack.knolo');
  const policyPath = path.join(workDir, 'policy.json');
  const auditDir = path.join(workDir, 'audit');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(allowPolicy, null, 2));

  return {
    workDir,
    image,
    imagePath,
    policyPath,
    auditDir,
    byteSha256: sha256Hex(image.bytes),
  };
}

test('LangGraph verified retriever searches pinned V5 image, records qr_ receipt, and emits verified answer', async (t) => {
  const fx = await setupFixture(t);
  const app = await createKnoloLangGraph({
    imageId: 'refund-pack',
    imagePath: fx.imagePath,
    expectedSha256: fx.byteSha256,
    expectedStateRoot: fx.image.stateRoot,
    policyPath: fx.policyPath,
    auditDir: fx.auditDir,
    packReference: 'example/refund-pack@1.0.0',
  });

  const result = await app.invoke({
    query: 'enterprise refunds',
    caller: { agentId: 'langgraph-agent', runId: 'smoke-1' },
  });

  assert.equal(result.status, 'answered');
  assert.equal(result.pinVerified, true);
  assert.equal(result.errorCode, null);
  assert.equal(result.byteSha256, fx.byteSha256);
  assert.equal(result.stateRoot, fx.image.stateRoot);
  assert.ok(result.receiptId && result.receiptId.startsWith('qr_'));
  assert.equal(result.documents.length, 1);
  assert.match(result.documents[0].pageContent, /Annual enterprise refunds/);
  assert.equal(result.documents[0].metadata.receiptId, result.receiptId);
  assert.equal(
    result.documents[0].metadata.compatibility,
    'knowledge-image-v5'
  );

  // Verify the portable receipt bundle independently against the raw V5 image bytes
  const rawImage = await readFile(fx.imagePath);
  const report = verifyKnoloReceiptBundleV1(result.receiptBundle, rawImage);
  assert.equal(report.ok, true);
  assert.equal(report.receiptId, result.receiptId);
  assert.equal(report.integrity, 'record-and-replay');
  assert.equal(report.decision, 'allow');

  // Verify the emitted knolo-verified-answer-v1 citation object
  assert.equal(result.verifiedAnswer.version, KNOLO_VERIFIED_ANSWER_VERSION);
  assert.equal(result.verifiedAnswer.pack.byteSha256, fx.byteSha256);
  assert.equal(result.verifiedAnswer.pack.stateRoot, fx.image.stateRoot);
  assert.match(result.verifiedAnswer.bundleSha256, /^sha256-[a-f0-9]{64}$/);
  assert.match(result.answer, new RegExp(result.receiptId));
});

test('LangGraph fails closed when image byte SHA-256 pin mismatches', async (t) => {
  const fx = await setupFixture(t);
  const app = await createKnoloLangGraph({
    imageId: 'refund-pack',
    imagePath: fx.imagePath,
    expectedSha256: '0'.repeat(64),
    expectedStateRoot: fx.image.stateRoot,
    policyPath: fx.policyPath,
    auditDir: fx.auditDir,
  });

  const result = await app.invoke({
    query: 'enterprise refunds',
    caller: { agentId: 'langgraph-agent', runId: 'smoke-bad-sha' },
  });

  assert.equal(result.status, 'refused');
  assert.equal(result.pinVerified, false);
  assert.equal(result.errorCode, 'PIN_SHA256_MISMATCH');
  assert.equal(result.documents.length, 0);
  assert.equal(result.receiptId, null);
  assert.match(result.answer, /Refused \[PIN_SHA256_MISMATCH\]/);
});

test('LangGraph fails closed when expected stateRoot pin mismatches', async (t) => {
  const fx = await setupFixture(t);
  const app = await createKnoloLangGraph({
    imageId: 'refund-pack',
    imagePath: fx.imagePath,
    expectedSha256: fx.byteSha256,
    expectedStateRoot: `sha256-${'f'.repeat(64)}`,
    policyPath: fx.policyPath,
    auditDir: fx.auditDir,
  });

  const result = await app.invoke({
    query: 'enterprise refunds',
    caller: { agentId: 'langgraph-agent', runId: 'smoke-bad-root' },
  });

  assert.equal(result.status, 'refused');
  assert.equal(result.pinVerified, false);
  assert.equal(result.errorCode, 'PIN_STATE_ROOT_MISMATCH');
  assert.equal(result.documents.length, 0);
  assert.equal(result.receiptId, null);
});

test('LangGraph refuses gracefully when no verified hits match the query', async (t) => {
  const fx = await setupFixture(t);
  const app = await createKnoloLangGraph({
    imageId: 'refund-pack',
    imagePath: fx.imagePath,
    expectedSha256: fx.byteSha256,
    expectedStateRoot: fx.image.stateRoot,
    policyPath: fx.policyPath,
    auditDir: fx.auditDir,
  });

  const result = await app.invoke({
    query: 'submarine telemetry',
    caller: { agentId: 'langgraph-agent', runId: 'smoke-no-hit' },
  });

  assert.equal(result.status, 'refused');
  assert.equal(result.pinVerified, true);
  assert.equal(result.errorCode, 'NO_VERIFIED_HITS');
  assert.equal(result.documents.length, 0);
  assert.ok(result.receiptId && result.receiptId.startsWith('qr_'));
  assert.match(result.answer, /Refused \[NO_VERIFIED_HITS\]/);
});

test('LangGraph retrieval is deterministic across repeated invocations', async (t) => {
  const fx = await setupFixture(t);
  const app = await createKnoloLangGraph({
    imageId: 'refund-pack',
    imagePath: fx.imagePath,
    expectedSha256: fx.byteSha256,
    expectedStateRoot: fx.image.stateRoot,
    policyPath: fx.policyPath,
    auditDir: fx.auditDir,
  });

  const r1 = await app.invoke({
    query: 'signing keys',
    caller: { agentId: 'langgraph-agent', runId: 'det-1' },
  });
  const r2 = await app.invoke({
    query: 'signing keys',
    caller: { agentId: 'langgraph-agent', runId: 'det-2' },
  });

  assert.equal(r1.status, 'answered');
  assert.equal(r2.status, 'answered');
  assert.notEqual(r1.receiptId, r2.receiptId);
  assert.equal(r1.stateRoot, r2.stateRoot);
  assert.deepEqual(
    r1.documents.map((d) => ({ id: d.metadata.id, text: d.pageContent })),
    r2.documents.map((d) => ({ id: d.metadata.id, text: d.pageContent }))
  );
});

test('LangGraph fails closed when caller agent is not authorized by mount policy', async (t) => {
  const fx = await setupFixture(t);
  const app = await createKnoloLangGraph({
    imageId: 'refund-pack',
    imagePath: fx.imagePath,
    expectedSha256: fx.byteSha256,
    expectedStateRoot: fx.image.stateRoot,
    policyPath: fx.policyPath,
    auditDir: fx.auditDir,
    agents: ['approved-agent-only'],
  });

  const result = await app.invoke({
    query: 'enterprise refunds',
    caller: { agentId: 'unauthorized-agent', runId: 'deny-1' },
  });

  assert.equal(result.status, 'refused');
  assert.equal(result.documents.length, 0);
  assert.equal(result.receiptId, null);
  assert.ok(result.errorCode && result.errorCode !== null);
  assert.match(result.answer, /^Refused \[/);
});
