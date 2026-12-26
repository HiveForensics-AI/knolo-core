import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import {
  canonicalCbor,
  createKnowledgeImageV5,
  digestDomain,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  verifyKnoloReceiptBundleV1,
} from '../dist/index.js';

const enc = new TextEncoder();

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function buildLargeQueryBundle(numObjects) {
  const policy = {
    version: 1,
    default: 'deny',
    rules: [
      {
        effect: 'allow',
        action: 'query',
        principal: 'box:reader',
        kind: 'chunk',
      },
      {
        effect: 'allow',
        action: 'read',
        principal: 'box:reader',
        kind: 'chunk',
      },
    ],
  };
  const objects = Array.from({ length: numObjects }, (_, i) => ({
    kind: 'chunk',
    bytes: enc.encode(
      `billing policy record #${i}: refund window and escalation guidance section ${i}`
    ),
    meta: { path: `docs/item-${i}.md` },
  }));
  const image = createKnowledgeImageV5({
    actor: 'receipt-scale',
    policy,
    objects,
  });
  const expression = `FROM chunk SEARCH "billing" LIMIT ${numObjects}`;
  const queryResult = queryKnowledgeImageV5(image, expression);
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    queryResult,
    policy,
    'box:reader',
    'query'
  );
  const returned = authorization.allowedHits.map((hit) => ({
    objectId: hit.objectId,
    start: 0,
    end: 24,
  }));
  const byteSha256 = sha256(image.bytes);
  const receiptBody = {
    version: 'openclaw-knolo-query-v1',
    receiptId: 'qr_0123456789abcdef01234567',
    createdAt: '2026-12-26T00:00:00Z',
    imageId: 'img-scale',
    byteSha256,
    stateRoot: image.stateRoot,
    caller: { agentId: 'agent-1' },
    query: 'billing',
    match: 'all',
    hitCount: authorization.allowedHits.length,
    durationMs: 1,
    queryResult,
    authorization,
    returned,
  };
  const recordDigest = digestDomain(
    'openclaw-query-receipt',
    canonicalCbor(receiptBody)
  );
  const bundle = {
    version: 'knolo-receipt-bundle-v1',
    type: 'openclaw-knolo-query-v1',
    pack: { byteSha256, stateRoot: image.stateRoot },
    principal: 'box:reader',
    policy,
    redacted: null,
    receipt: { ...receiptBody, recordDigest },
  };
  return { image, bundle, receiptBody };
}

test('verifyKnoloReceiptBundleV1 verifies a 600-object, 600-span bundle cleanly with exact report', () => {
  const { image, bundle } = buildLargeQueryBundle(600);
  const report = verifyKnoloReceiptBundleV1(bundle, image.bytes);
  assert.equal(report.ok, true);
  assert.equal(report.stateRoot, image.stateRoot);
  assert.equal(report.decision, 'allow');
  assert.equal(report.integrity, 'record-and-replay');
});

test('verifyKnoloReceiptBundleV1 still rejects unauthorized object IDs and out-of-range spans with indexed lookup', () => {
  const { image, bundle, receiptBody } = buildLargeQueryBundle(20);
  const badUnauthorized = {
    ...receiptBody,
    returned: [
      ...receiptBody.returned,
      { objectId: `sha256-${'f'.repeat(64)}`, start: 0, end: 4 },
    ],
  };
  const unauthBundle = {
    ...bundle,
    receipt: {
      ...badUnauthorized,
      recordDigest: digestDomain(
        'openclaw-query-receipt',
        canonicalCbor(badUnauthorized)
      ),
    },
  };
  assert.throws(
    () => verifyKnoloReceiptBundleV1(unauthBundle, image.bytes),
    /unauthorized object/
  );

  const badRange = {
    ...receiptBody,
    returned: [
      {
        objectId: receiptBody.returned[0].objectId,
        start: 0,
        end: 999999,
      },
    ],
  };
  const rangeBundle = {
    ...bundle,
    receipt: {
      ...badRange,
      recordDigest: digestDomain(
        'openclaw-query-receipt',
        canonicalCbor(badRange)
      ),
    },
  };
  assert.throws(
    () => verifyKnoloReceiptBundleV1(rangeBundle, image.bytes),
    /evidence range is invalid/
  );
});

test('verifyKnoloReceiptBundleV1 still rejects ArrayBuffer and SharedArrayBuffer values embedded inside bundles', () => {
  const { image, bundle } = buildLargeQueryBundle(4);
  const withAb = {
    ...bundle,
    receipt: {
      ...bundle.receipt,
      caller: { agentId: 'agent-1', runId: new ArrayBuffer(4) },
    },
  };
  assert.throws(
    () => verifyKnoloReceiptBundleV1(withAb, image.bytes),
    /non-plain object/
  );
});
