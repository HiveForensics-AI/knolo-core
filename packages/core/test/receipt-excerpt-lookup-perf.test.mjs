import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5,
  KNOLO_RECEIPT_BUNDLE_VERSION,
  OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION,
  queryKnowledgeImageV5,
  verifyKnoloReceiptBundleV1,
} from '../dist/index.js';
import {
  createBoundedExcerpt,
  verifyBoundedExcerpt,
} from '../dist/composition/excerpt.js';

const encoder = new TextEncoder();

test('createBoundedExcerpt and verifyBoundedExcerpt scale cleanly over large V5 images while rejecting missing/mismatched objects', () => {
  const count = 1200;
  const objects = [];
  for (let i = 0; i < count; i += 1) {
    objects.push({
      kind: 'chunk',
      bytes: encoder.encode(`doc-${i} shared-token payload-${i}`),
      meta: { scope: 'files', path: `docs/doc-${i}.md` },
    });
  }
  const built = createKnowledgeImageV5({
    actor: 'perf-test',
    objects,
  });
  const selectedIds = built.objects.slice(-64).map((obj) => obj.id);

  const t0 = performance.now();
  const { excerpt } = createBoundedExcerpt({
    image: built,
    objectIds: selectedIds,
  });
  const verified = verifyBoundedExcerpt(excerpt, { image: built });
  const elapsedMs = performance.now() - t0;

  assert.equal(verified.ok, true);
  assert.equal(excerpt.objects.length, 64);
  assert.ok(
    elapsedMs < 2000,
    `Expected fast indexed lookup, took ${elapsedMs.toFixed(1)}ms`
  );

  // Verify tampered object kind still fails closed
  const badKind = structuredClone(excerpt);
  badKind.objects[0].kind = 'claim';
  const badRes = verifyBoundedExcerpt(badKind, { image: built });
  assert.equal(badRes.ok, false);
});

test('verifyKnoloReceiptBundleV1 validates many returned spans over large images using indexed lookups and still rejects unauthorized spans', () => {
  const policy = {
    version: 1,
    default: 'deny',
    rules: [
      {
        effect: 'allow',
        action: 'query',
        principal: 'agent-a',
        kind: 'chunk',
      },
      {
        effect: 'allow',
        action: 'read',
        principal: 'agent-a',
        kind: 'chunk',
      },
    ],
  };
  const count = 800;
  const objects = [];
  for (let i = 0; i < count; i += 1) {
    objects.push({
      kind: 'chunk',
      bytes: encoder.encode(`entry-${i} commonkeyword evidence payload`),
      meta: { scope: 'files', path: `files/e-${i}.md` },
    });
  }
  const built = createKnowledgeImageV5({
    actor: 'perf-test',
    policy,
    objects,
  });
  const byteSha256 = createHash('sha256').update(built.bytes).digest('hex');
  const queryResult = queryKnowledgeImageV5(
    built,
    'FROM chunk SEARCH "commonkeyword" LIMIT 200'
  );
  const authorization = evaluateKnowledgeQueryPolicyV5(
    built,
    queryResult,
    policy,
    'agent-a',
    'query'
  );
  const returned = authorization.allowedHits.map((hit) => ({
    objectId: hit.objectId,
    start: 0,
    end: 10,
  }));
  const bundle = {
    version: KNOLO_RECEIPT_BUNDLE_VERSION,
    type: OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION,
    pack: {
      byteSha256,
      stateRoot: built.stateRoot,
    },
    principal: 'agent-a',
    policy,
    redacted: { caller: true },
    receipt: {
      version: OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION,
      receiptId: 'qr_0123456789abcdef01234567',
      createdAt: '2026-12-26T00:00:00.000Z',
      imageId: 'perf-pack',
      byteSha256,
      stateRoot: built.stateRoot,
      query: 'commonkeyword',
      match: queryResult.plan.textQuery?.mode ?? 'all',
      hitCount: authorization.allowedHits.length,
      durationMs: 1,
      queryResult,
      authorization,
      returned,
    },
  };

  const t0 = performance.now();
  const report = verifyKnoloReceiptBundleV1(bundle, built.bytes);
  const elapsedMs = performance.now() - t0;
  assert.equal(report.ok, true);
  assert.equal(returned.length, 200);
  assert.ok(
    elapsedMs < 3000,
    `Expected fast verification, took ${elapsedMs.toFixed(1)}ms`
  );

  // Unauthorized object span must still be rejected
  const allowedSet = new Set(authorization.allowedHits.map((h) => h.objectId));
  const unauthorizedObj = built.objects.find((obj) => !allowedSet.has(obj.id));
  assert.ok(unauthorizedObj);
  const badBundle = structuredClone(bundle);
  badBundle.receipt.returned.push({
    objectId: unauthorizedObj.id,
    start: 0,
    end: 5,
  });
  assert.throws(
    () => verifyKnoloReceiptBundleV1(badBundle, built.bytes),
    /unauthorized object/i
  );
});
