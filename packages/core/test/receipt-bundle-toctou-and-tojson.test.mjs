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
    const out = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) out[key] = stable(value[key]);
    }
    return out;
  }
  return value;
}

function makeFixtures() {
  const image = createKnowledgeImageV5({
    actor: 'receipt-bundle-toctou-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('billing note for receipt test'),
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
  const queryBody = {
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
    returned: [{ objectId: hit.objectId, start: 0, end: 7 }],
  };
  const queryBundle = {
    version: 'knolo-receipt-bundle-v1',
    type: 'openclaw-knolo-query-v1',
    pack: { byteSha256: queryBody.byteSha256, stateRoot: image.stateRoot },
    principal: 'box:reader',
    policy,
    redacted: null,
    receipt: {
      ...queryBody,
      recordDigest: digestDomain('openclaw-query-receipt', canonicalCbor(queryBody)),
    },
  };
  const evidenceBody = {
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
  const evidenceBundle = {
    version: 'knolo-receipt-bundle-v1',
    type: 'knolo-mcp-evidence-receipt-v1',
    pack: { byteSha256: evidenceBody.byteSha256, stateRoot: image.stateRoot },
    principal: 'box:reader',
    policy,
    redacted: null,
    receipt: {
      ...evidenceBody,
      recordDigest: createHash('sha256')
        .update(JSON.stringify(stable(evidenceBody)))
        .digest('hex'),
    },
  };
  return { image, queryBody, queryBundle, evidenceBody, evidenceBundle, authorization };
}

test('verifyKnoloReceiptBundleV1 blocks toJSON() forgery on authorization and evidence outcome', () => {
  const { image, queryBundle, evidenceBundle, authorization } = makeFixtures();

  // Redacted query bundle with forged authorization carrying toJSON() returning expected authorization.
  const forgedAuthBundle = structuredClone(queryBundle);
  forgedAuthBundle.redacted = { caller: true };
  delete forgedAuthBundle.receipt.caller;
  delete forgedAuthBundle.receipt.recordDigest;
  forgedAuthBundle.receipt.authorization = {
    decision: 'FORGED_ALLOW',
    hacked: true,
    toJSON() {
      return stable(authorization);
    },
  };
  assert.throws(
    () => verifyKnoloReceiptBundleV1(forgedAuthBundle, image.bytes),
    /non-plain|non-JSON/i
  );

  // Unredacted evidence bundle with forged outcome carrying toJSON() returning signed valid outcome.
  const forgedOutcomeBundle = structuredClone(evidenceBundle);
  const validOutcome = structuredClone(evidenceBundle.receipt.outcome);
  forgedOutcomeBundle.receipt.outcome = {
    ok: false,
    status: 'VIOLATED',
    toJSON() {
      return stable(validOutcome);
    },
  };
  assert.throws(
    () => verifyKnoloReceiptBundleV1(forgedOutcomeBundle, image.bytes),
    /non-plain|non-JSON/i
  );
});

test('verifyKnoloReceiptBundleV1 snapshots once to prevent getter TOCTOU on query and recordDigest', () => {
  const { image, queryBody, queryBundle } = makeFixtures();
  const unrelatedQuery = 'REFUND POLICY (UNRELATED)';
  const forgedDigest = digestDomain(
    'openclaw-query-receipt',
    canonicalCbor({ ...queryBody, query: unrelatedQuery })
  );

  let queryReads = 0;
  const toctouBundle = structuredClone(queryBundle);
  toctouBundle.receipt.recordDigest = forgedDigest;
  Object.defineProperty(toctouBundle.receipt, 'query', {
    enumerable: true,
    get() {
      queryReads += 1;
      return queryReads === 2 ? unrelatedQuery : queryBody.query;
    },
  });
  assert.throws(
    () => verifyKnoloReceiptBundleV1(toctouBundle, image.bytes),
    /record digest mismatch|query text does not match/i
  );
  assert.equal(queryReads, 1);
});

test('verifyKnoloReceiptBundleV1 enforces closed schemas on unredacted receipts, caller, and outcome, strips inherited match, and validates image bytes', () => {
  const { image, queryBody, queryBundle, evidenceBody, evidenceBundle } = makeFixtures();

  // Unknown extra field on unredacted query receipt (even if covered by recordDigest) must fail.
  const extraQueryBody = { ...queryBody, smuggled: 'evil' };
  const extraQueryBundle = {
    ...structuredClone(queryBundle),
    receipt: {
      ...extraQueryBody,
      recordDigest: digestDomain('openclaw-query-receipt', canonicalCbor(extraQueryBody)),
    },
  };
  assert.throws(() => verifyKnoloReceiptBundleV1(extraQueryBundle, image.bytes), /unknown field/i);

  // Unknown extra field on caller must fail.
  const extraCallerBody = {
    ...queryBody,
    caller: { agentId: 'mcp', extraRole: 'admin' },
  };
  const extraCallerBundle = {
    ...structuredClone(queryBundle),
    receipt: {
      ...extraCallerBody,
      recordDigest: digestDomain('openclaw-query-receipt', canonicalCbor(extraCallerBody)),
    },
  };
  assert.throws(() => verifyKnoloReceiptBundleV1(extraCallerBundle, image.bytes), /unknown field/i);

  // Unknown extra field on unredacted evidence receipt or outcome must fail.
  const extraEvBody = {
    ...evidenceBody,
    outcome: { ...evidenceBody.outcome, injected: true },
  };
  const extraEvBundle = {
    ...structuredClone(evidenceBundle),
    receipt: {
      ...extraEvBody,
      recordDigest: createHash('sha256')
        .update(JSON.stringify(stable(extraEvBody)))
        .digest('hex'),
    },
  };
  assert.throws(() => verifyKnoloReceiptBundleV1(extraEvBundle, image.bytes), /unknown field/i);

  // Prototype-inherited match/hitCount on receipt must not leak into checkQueryMatch.
  const plainReceipt = structuredClone(queryBundle.receipt);
  delete plainReceipt.caller;
  delete plainReceipt.recordDigest;
  delete plainReceipt.match;
  delete plainReceipt.hitCount;
  const protoReceipt = Object.assign(
    Object.create({ match: 'none', hitCount: 0 }),
    plainReceipt
  );
  const protoBundle = {
    ...structuredClone(queryBundle),
    redacted: { caller: true },
    receipt: protoReceipt,
  };
  const report = verifyKnoloReceiptBundleV1(protoBundle, image.bytes);
  assert.equal(report.ok, true);

  // Non-binary and detached image inputs must fail cleanly.
  for (const badImage of [null, undefined, 123, 'not-bytes', {}]) {
    assert.throws(
      () => verifyKnoloReceiptBundleV1(queryBundle, badImage),
      /non-detached Uint8Array or ArrayBuffer/i
    );
  }
  const buf = new ArrayBuffer(16);
  const detached = new Uint8Array(buf);
  structuredClone(buf, { transfer: [buf] });
  assert.throws(
    () => verifyKnoloReceiptBundleV1(queryBundle, detached),
    /detached/i
  );
});
