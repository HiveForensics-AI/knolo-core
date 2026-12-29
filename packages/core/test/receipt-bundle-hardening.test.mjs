import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  verifyKnoloReceiptBundleV1,
} from '../dist/index.js';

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
    { effect: 'allow', action: 'read', principal: 'box:reader', kind: 'chunk' },
  ],
};

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function makeRedactedQueryBundle() {
  const text = 'billing note';
  const image = createKnowledgeImageV5({
    actor: 'receipt-hardening-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(text),
        meta: { path: 'skills/SKILL.md' },
      },
    ],
  });
  const expression = 'FROM chunk SEARCH "billing" LIMIT 5';
  const queryResult = queryKnowledgeImageV5(image, expression);
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    queryResult,
    policy,
    'box:reader',
    'query'
  );
  const hit = authorization.allowedHits[0];
  const bundle = {
    version: 'knolo-receipt-bundle-v1',
    type: 'openclaw-knolo-query-v1',
    pack: {
      byteSha256: sha256(image.bytes),
      stateRoot: image.stateRoot,
    },
    principal: 'box:reader',
    policy,
    redacted: { caller: true },
    receipt: {
      version: 'openclaw-knolo-query-v1',
      receiptId: 'qr_0123456789abcdef01234567',
      createdAt: '2026-12-01T00:00:00.000Z',
      imageId: 'skills',
      byteSha256: sha256(image.bytes),
      stateRoot: image.stateRoot,
      query: expression,
      match: 'all',
      hitCount: authorization.allowedHits.length,
      durationMs: 4,
      queryResult,
      authorization,
      returned: [{ objectId: hit.objectId, start: 0, end: 7 }],
    },
  };
  return { image, bundle };
}

function reverseKeys(value) {
  if (Array.isArray(value)) return value.map(reverseKeys);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).reverse()) {
      out[key] = reverseKeys(value[key]);
    }
    return out;
  }
  return value;
}

test('verifyKnoloReceiptBundleV1 accepts key-reordered authorization objects', () => {
  const { image, bundle } = makeRedactedQueryBundle();
  bundle.receipt.authorization = reverseKeys(bundle.receipt.authorization);
  const report = verifyKnoloReceiptBundleV1(bundle, image.bytes);
  assert.equal(report.ok, true);
  assert.equal(report.decision, 'allow');
});

test('verifyKnoloReceiptBundleV1 rejects inherited bundle and redaction properties', () => {
  const { image, bundle } = makeRedactedQueryBundle();
  const inheritedBundle = Object.create(bundle);
  assert.throws(
    () => verifyKnoloReceiptBundleV1(inheritedBundle, image.bytes),
    /Unsupported receipt bundle/
  );

  const inheritedRedacted = {
    ...bundle,
    redacted: Object.create({ caller: true }),
  };
  assert.throws(
    () => verifyKnoloReceiptBundleV1(inheritedRedacted, image.bytes),
    /redaction must name the caller/
  );
});

test('verifyKnoloReceiptBundleV1 rejects -0 counts/spans and sparse returned arrays', () => {
  const { image, bundle } = makeRedactedQueryBundle();

  const negDuration = structuredClone(bundle);
  negDuration.receipt.durationMs = -0;
  assert.throws(
    () => verifyKnoloReceiptBundleV1(negDuration, image.bytes),
    /duration is invalid/
  );

  const negStart = structuredClone(bundle);
  negStart.receipt.returned[0].start = -0;
  assert.throws(
    () => verifyKnoloReceiptBundleV1(negStart, image.bytes),
    /unauthorized object/
  );

  const sparseReturned = structuredClone(bundle);
  const arr = [];
  arr.length = 1;
  sparseReturned.receipt.returned = arr;
  assert.throws(
    () => verifyKnoloReceiptBundleV1(sparseReturned, image.bytes),
    /returned entries are invalid/
  );
});

test('verifyKnoloReceiptBundleV1 binds returned entries to the authorized hits', () => {
  const image = createKnowledgeImageV5({
    actor: 'receipt-hardening-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('billing note alpha'),
        meta: { path: 'a.md' },
      },
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('billing note beta'),
        meta: { path: 'b.md' },
      },
    ],
  });
  const expression = 'FROM chunk SEARCH "billing" LIMIT 5';
  const queryResult = queryKnowledgeImageV5(image, expression);
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    queryResult,
    policy,
    'box:reader',
    'query'
  );
  assert.equal(authorization.allowedHits.length, 2);
  const honestReturned = authorization.allowedHits.map((hit) => ({
    objectId: hit.objectId,
    start: 0,
    end: 7,
  }));
  const bundleWith = (returned) => ({
    version: 'knolo-receipt-bundle-v1',
    type: 'openclaw-knolo-query-v1',
    pack: { byteSha256: sha256(image.bytes), stateRoot: image.stateRoot },
    principal: 'box:reader',
    policy,
    redacted: { caller: true },
    receipt: {
      version: 'openclaw-knolo-query-v1',
      receiptId: 'qr_0123456789abcdef01234567',
      createdAt: '2026-12-01T00:00:00.000Z',
      imageId: 'skills',
      byteSha256: sha256(image.bytes),
      stateRoot: image.stateRoot,
      query: expression,
      match: 'all',
      hitCount: authorization.allowedHits.length,
      durationMs: 4,
      queryResult,
      authorization,
      returned,
    },
  });

  assert.equal(
    verifyKnoloReceiptBundleV1(bundleWith(honestReturned), image.bytes).ok,
    true
  );
  // Each entry below names an authorized object with an in-range span, so
  // per-entry checks alone accepted all of them before this binding.
  const forged = [
    [],
    [honestReturned[0]],
    [honestReturned[0], honestReturned[0]],
    [...honestReturned, honestReturned[0]],
    [...honestReturned].reverse(),
  ];
  for (const returned of forged) {
    assert.throws(
      () => verifyKnoloReceiptBundleV1(bundleWith(returned), image.bytes),
      /returned entries do not match the authorized hits/
    );
  }
  const emptySpan = honestReturned.map((entry) => ({
    ...entry,
    start: 3,
    end: 3,
  }));
  assert.throws(
    () => verifyKnoloReceiptBundleV1(bundleWith(emptySpan), image.bytes),
    /evidence range is invalid/
  );
});
