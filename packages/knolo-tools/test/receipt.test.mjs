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
} from '@knolo/core';

import {
  KNOLO_VERIFIED_ANSWER_VERSION,
  buildVerifiedAnswer,
  citeReceiptBundle,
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

function imageWith(text) {
  return createKnowledgeImageV5({
    actor: 'tools-receipt-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(text),
        meta: { path: 'skills/SKILL.md' },
      },
    ],
  });
}

function queryBundle(image, text = 'billing note') {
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
  const body = {
    version: 'openclaw-knolo-query-v1',
    receiptId: 'qr_0123456789abcdef01234567',
    createdAt: '2026-12-01T00:00:00.000Z',
    imageId: 'skills',
    byteSha256: sha256(image.bytes),
    stateRoot: image.stateRoot,
    caller: { agentId: 'mcp', runId: 'run-1' },
    query: expression,
    match: 'all',
    hitCount: authorization.allowedHits.length,
    durationMs: 4,
    queryResult,
    authorization,
    returned: hit
      ? [{ objectId: hit.objectId, start: 0, end: Math.min(7, text.length) }]
      : [],
  };
  const receipt = {
    ...body,
    recordDigest: digestDomain('openclaw-query-receipt', canonicalCbor(body)),
  };
  return {
    version: 'knolo-receipt-bundle-v1',
    type: 'openclaw-knolo-query-v1',
    pack: {
      byteSha256: receipt.byteSha256,
      stateRoot: receipt.stateRoot,
      reference: 'hiveforensicsai/refund-notes@1.0.0',
    },
    principal: 'box:reader',
    policy,
    redacted: null,
    receipt,
  };
}

function rawBytes(bundle) {
  return new TextEncoder().encode(JSON.stringify(bundle));
}

test('citeReceiptBundle returns the core report and a pinned answer', () => {
  const image = imageWith('billing note and shipping note');
  const bundle = queryBundle(image);
  const raw = rawBytes(bundle);

  const { report, answer } = citeReceiptBundle(bundle, image.bytes, raw);

  // Same verdict the core verifier produces.
  const direct = verifyKnoloReceiptBundleV1(bundle, image.bytes);
  assert.deepEqual(report, direct);
  assert.equal(report.ok, true);

  // Answer matches what `knolo receipt cite` prints.
  assert.equal(answer.version, KNOLO_VERIFIED_ANSWER_VERSION);
  assert.equal(answer.bundleSha256, `sha256-${sha256(raw)}`);
  assert.equal(answer.pack.byteSha256, bundle.pack.byteSha256);
  assert.equal(answer.pack.stateRoot, bundle.pack.stateRoot);
  assert.equal(answer.pack.reference, 'hiveforensicsai/refund-notes@1.0.0');
});

test('buildVerifiedAnswer omits reference when the pack has none', () => {
  const image = imageWith('billing note');
  const bundle = queryBundle(image);
  delete bundle.pack.reference;
  const answer = buildVerifiedAnswer(bundle, rawBytes(bundle));
  assert.equal('reference' in answer.pack, false);
  assert.equal(answer.version, 'knolo-verified-answer-v1');
});

test('citeReceiptBundle rejects a bundle whose image does not match', () => {
  const image = imageWith('billing note');
  const bundle = queryBundle(image);
  const other = imageWith('a different pack');
  assert.throws(() => citeReceiptBundle(bundle, other.bytes, rawBytes(bundle)));
});

test('bundleSha256 tracks the raw bytes, not the parsed object', () => {
  const image = imageWith('billing note');
  const bundle = queryBundle(image);
  // Pretty-printed raw bytes hash differently than compact JSON, and both are
  // valid: the answer pins whatever bytes the caller actually read.
  const compact = new TextEncoder().encode(JSON.stringify(bundle));
  const pretty = new TextEncoder().encode(JSON.stringify(bundle, null, 2));
  const a = buildVerifiedAnswer(bundle, compact);
  const b = buildVerifiedAnswer(bundle, pretty);
  assert.notEqual(a.bundleSha256, b.bundleSha256);
  assert.equal(a.bundleSha256, `sha256-${sha256(compact)}`);
  assert.equal(b.bundleSha256, `sha256-${sha256(pretty)}`);
});
