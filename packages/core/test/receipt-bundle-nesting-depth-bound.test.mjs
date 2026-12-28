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

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) sorted[key] = stable(value[key]);
    }
    return sorted;
  }
  return value;
}

function evidenceDigest(body) {
  return createHash('sha256')
    .update(JSON.stringify(stable(body)))
    .digest('hex');
}

function makeTestImage() {
  return createKnowledgeImageV5({
    actor: 'receipt-depth-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('billing note for depth bound test'),
        meta: { path: 'skills/SKILL.md' },
      },
    ],
  });
}

function makeValidQueryBundle(image) {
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
    caller: { agentId: 'mcp', runId: 'run-depth' },
    query: expression,
    match: 'all',
    hitCount: authorization.allowedHits.length,
    durationMs: 3,
    queryResult,
    authorization,
    returned: [{ objectId: hit.objectId, start: 0, end: 7 }],
  };
  return {
    version: 'knolo-receipt-bundle-v1',
    type: 'openclaw-knolo-query-v1',
    pack: {
      byteSha256: body.byteSha256,
      stateRoot: body.stateRoot,
    },
    principal: 'box:reader',
    policy,
    redacted: null,
    receipt: {
      ...body,
      recordDigest: digestDomain('openclaw-query-receipt', canonicalCbor(body)),
    },
  };
}

function makeValidEvidenceBundle(image) {
  const body = {
    version: 'knolo-mcp-evidence-receipt-v1',
    receiptId: 'er_0123456789abcdef01234567',
    createdAt: '2026-12-01T00:00:00.000Z',
    imageId: 'skills',
    byteSha256: sha256(image.bytes),
    stateRoot: image.stateRoot,
    caller: { agentId: 'mcp' },
    tool: 'knolo_kite_verify',
    graphSha256: null,
    outcome: { ok: true, status: 'SATISFIED', code: 'ok' },
  };
  return {
    version: 'knolo-receipt-bundle-v1',
    type: 'knolo-mcp-evidence-receipt-v1',
    pack: {
      byteSha256: body.byteSha256,
      stateRoot: body.stateRoot,
    },
    principal: 'box:reader',
    policy,
    redacted: null,
    receipt: { ...body, recordDigest: evidenceDigest(body) },
  };
}

function buildDeepObject(depth) {
  let node = { leaf: 'x' };
  for (let i = 0; i < depth; i += 1) {
    node = { next: node };
  }
  return node;
}

function buildDeepArray(depth) {
  let node = ['x'];
  for (let i = 0; i < depth; i += 1) {
    node = [node];
  }
  return node;
}

test('verifyKnoloReceiptBundleV1 rejects deeply nested objects cleanly instead of overflowing the stack', () => {
  const image = makeTestImage();
  const baseBundle = makeValidQueryBundle(image);

  for (const depth of [130, 200, 15000]) {
    const nestedBundle = {
      ...baseBundle,
      receipt: {
        ...baseBundle.receipt,
        authorization: buildDeepObject(depth),
      },
    };
    assert.throws(
      () => verifyKnoloReceiptBundleV1(nestedBundle, image.bytes),
      (err) =>
        err instanceof Error &&
        !(err instanceof RangeError) &&
        /nesting depth/i.test(err.message),
      `expected nesting depth Error for object depth ${depth}`
    );
  }
});

test('verifyKnoloReceiptBundleV1 rejects deeply nested arrays cleanly instead of overflowing the stack', () => {
  const image = makeTestImage();
  const baseBundle = makeValidEvidenceBundle(image);

  for (const depth of [130, 200, 15000]) {
    const nestedBundle = {
      ...baseBundle,
      receipt: {
        ...baseBundle.receipt,
        outcome: buildDeepArray(depth),
      },
    };
    assert.throws(
      () => verifyKnoloReceiptBundleV1(nestedBundle, image.bytes),
      (err) =>
        err instanceof Error &&
        !(err instanceof RangeError) &&
        /nesting depth/i.test(err.message),
      `expected nesting depth Error for array depth ${depth}`
    );
  }
});

test('verifyKnoloReceiptBundleV1 continues to verify valid query and evidence bundles well within depth 128', () => {
  const image = makeTestImage();

  const queryReport = verifyKnoloReceiptBundleV1(
    makeValidQueryBundle(image),
    image.bytes
  );
  assert.equal(queryReport.ok, true);
  assert.equal(queryReport.decision, 'allow');

  const evidenceReport = verifyKnoloReceiptBundleV1(
    makeValidEvidenceBundle(image),
    image.bytes
  );
  assert.equal(evidenceReport.ok, true);
  assert.equal(evidenceReport.tool, 'knolo_kite_verify');
});
