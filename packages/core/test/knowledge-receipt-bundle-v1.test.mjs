import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  canonicalCbor,
  createKnowledgeImageV5,
  digestDomain,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  verifyKnowledgeQueryReceiptBundleV1,
} from '../dist/index.js';

function fixture() {
  const policy = { version: 1, default: 'allow' };
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Invoice retention policy'),
        meta: { source: 'policy.md' },
      },
    ],
    policy,
  });
  const queryResult = queryKnowledgeImageV5(image, {
    version: 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 5,
    textQuery: {
      mode: 'all',
      terms: [{ text: 'invoice', phrase: false }],
      rank: 'relevance',
    },
  });
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    queryResult,
    policy,
    'support:reader',
    'query'
  );
  const body = {
    version: 'openclaw-knolo-query-v1',
    receiptId: 'qr_0123456789abcdef01234567',
    createdAt: '2026-11-30T00:00:00.000Z',
    imageId: 'support',
    byteSha256: createHash('sha256').update(image.bytes).digest('hex'),
    stateRoot: image.stateRoot,
    caller: { agentId: 'mcp', sessionId: 'session-1' },
    query: 'invoice',
    match: 'all',
    hitCount: authorization.allowedHits.length,
    durationMs: 1,
    queryResult,
    authorization,
    returned: [
      {
        objectId: authorization.allowedHits[0].objectId,
        start: 0,
        end: image.objects[0].bytes.length,
      },
    ],
  };
  const receipt = {
    ...body,
    recordDigest: digestDomain('openclaw-query-receipt', canonicalCbor(body)),
  };
  return {
    image,
    policy,
    bundle: {
      version: 1,
      type: 'openclaw-knolo-query-v1',
      receipt,
      pack: {
        byteSha256: body.byteSha256,
        stateRoot: image.stateRoot,
      },
      principal: 'support:reader',
      policy,
    },
  };
}

test('portable query receipt verifies from bundle and image bytes alone', () => {
  const { image, bundle } = fixture();
  const result = verifyKnowledgeQueryReceiptBundleV1(bundle, image.bytes);
  assert.equal(result.verified, true);
  assert.equal(result.recordDigestVerified, true);
  assert.equal(result.redacted, false);
  assert.equal(result.principal, 'support:reader');
  assert.equal(result.allowedHits, 1);
});

function sortJsonKeys(value) {
  if (Array.isArray(value)) return value.map(sortJsonKeys);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, sortJsonKeys(value[key])])
    );
  }
  return value;
}

test('portable receipt verification is independent of JSON object key order', () => {
  const { image, bundle } = fixture();
  const reordered = sortJsonKeys(bundle);
  const result = verifyKnowledgeQueryReceiptBundleV1(reordered, image.bytes);
  assert.equal(result.verified, true);
  assert.equal(result.recordDigestVerified, true);
});

test('portable query receipt rejects changed image bytes', () => {
  const { image, bundle } = fixture();
  const changedImage = new Uint8Array(image.bytes);
  changedImage[changedImage.length - 1] ^= 0xff;
  assert.throws(
    () => verifyKnowledgeQueryReceiptBundleV1(bundle, changedImage),
    /byte digest mismatch/i
  );
});

test('portable query receipt rejects a changed query plan', () => {
  const { image, bundle } = fixture();
  const changed = structuredClone(bundle);
  changed.receipt.queryResult.plan.textQuery.terms[0].text = 'payroll';
  const changedBody = { ...changed.receipt };
  delete changedBody.recordDigest;
  changed.receipt.recordDigest = digestDomain(
    'openclaw-query-receipt',
    canonicalCbor(changedBody)
  );
  assert.throws(
    () => verifyKnowledgeQueryReceiptBundleV1(changed, image.bytes),
    /query result root mismatch/i
  );
});

test('portable query receipt rejects a wrong image state root', () => {
  const { image, bundle } = fixture();
  const changed = structuredClone(bundle);
  changed.pack.stateRoot = `sha256-${'0'.repeat(64)}`;
  assert.throws(
    () => verifyKnowledgeQueryReceiptBundleV1(changed, image.bytes),
    /state root mismatch/i
  );
});

test('caller-redacted bundle preserves query and authorization verification', () => {
  const { image, bundle } = fixture();
  const changed = structuredClone(bundle);
  delete changed.receipt.caller;
  changed.redaction = { caller: 'omitted' };
  const result = verifyKnowledgeQueryReceiptBundleV1(changed, image.bytes);
  assert.equal(result.verified, true);
  assert.equal(result.redacted, true);
  assert.equal(result.recordDigestVerified, false);
});

test('redaction marker cannot conceal a caller that remains in the record', () => {
  const { image, bundle } = fixture();
  const changed = structuredClone(bundle);
  changed.redaction = { caller: 'omitted' };
  assert.throws(
    () => verifyKnowledgeQueryReceiptBundleV1(changed, image.bytes),
    /must omit caller/i
  );
});

test('caller omission requires an explicit redaction declaration', () => {
  const { image, bundle } = fixture();
  const changed = structuredClone(bundle);
  delete changed.receipt.caller;
  assert.throws(
    () => verifyKnowledgeQueryReceiptBundleV1(changed, image.bytes),
    /caller is required/i
  );
});

test('portable query receipt rejects an out-of-bounds returned evidence range', () => {
  const { image, bundle } = fixture();
  const changed = structuredClone(bundle);
  changed.receipt.returned[0].end = image.objects[0].bytes.length + 1;
  const changedBody = { ...changed.receipt };
  delete changedBody.recordDigest;
  changed.receipt.recordDigest = digestDomain(
    'openclaw-query-receipt',
    canonicalCbor(changedBody)
  );
  assert.throws(
    () => verifyKnowledgeQueryReceiptBundleV1(changed, image.bytes),
    /invalid or unauthorized range/i
  );
});

test('portable query receipt rejects a modified record digest', () => {
  const { image, bundle } = fixture();
  const changed = structuredClone(bundle);
  changed.receipt.query = 'payroll';
  assert.throws(
    () => verifyKnowledgeQueryReceiptBundleV1(changed, image.bytes),
    /record digest mismatch/i
  );
});

test('portable query receipt rejects a changed policy', () => {
  const { image, bundle } = fixture();
  const changed = structuredClone(bundle);
  changed.policy.default = 'deny';
  assert.throws(
    () => verifyKnowledgeQueryReceiptBundleV1(changed, image.bytes),
    /policy root does not match/i
  );
});
