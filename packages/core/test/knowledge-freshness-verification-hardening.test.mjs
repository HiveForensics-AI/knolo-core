import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KNOWLEDGE_FRESHNESS_RECEIPT_VERSION,
  canonicalCbor,
  checkKnowledgeFreshnessEntriesV1,
  checkKnowledgeImageFreshnessV5,
  createKnowledgeImageV5,
  digestDomain,
  verifyKnowledgeFreshnessReceiptV1,
} from '../dist/index.js';

const encoder = new TextEncoder();

function signReceipt(body) {
  return {
    ...body,
    receiptDigest: digestDomain(
      KNOWLEDGE_FRESHNESS_RECEIPT_VERSION,
      canonicalCbor(body)
    ),
  };
}

test('verifyKnowledgeFreshnessReceiptV1 rejects semantically forged pre-pack receipts even with matching digests', () => {
  const base = checkKnowledgeFreshnessEntriesV1(
    [
      {
        id: 'docs/stale.md',
        path: 'docs/stale.md',
        reviewBy: '2026-12-01',
        owner: 'ops',
        source: 'docs/stale.md',
      },
    ],
    { asOf: '2026-12-20' }
  );
  assert.equal(base.ok, false);
  assert.equal(base.entries[0].status, 'expired');

  const forgedFresh = signReceipt({
    version: base.version,
    scope: 'pre-pack',
    ok: true,
    asOf: base.asOf,
    policy: base.policy,
    summary: {
      checked: 1,
      fresh: 1,
      expiring: 0,
      expired: 0,
      invalidReviewBy: 0,
      missingReviewBy: 0,
      missingOwner: 0,
      missingSource: 0,
      errors: 0,
      warnings: 0,
    },
    entries: [
      {
        ...base.entries[0],
        daysRemaining: 30,
        status: 'fresh',
      },
    ],
    findings: [],
  });
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(forgedFresh),
    /status mismatch/
  );

  const forgedDays = signReceipt({
    version: base.version,
    scope: 'pre-pack',
    ok: false,
    asOf: base.asOf,
    policy: base.policy,
    summary: base.summary,
    entries: [
      {
        ...base.entries[0],
        daysRemaining: -1,
      },
    ],
    findings: base.findings,
  });
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(forgedDays),
    /daysRemaining mismatch/
  );

  const missingOwnerBase = checkKnowledgeFreshnessEntriesV1(
    [
      {
        id: 'docs/no-owner.md',
        path: 'docs/no-owner.md',
        reviewBy: '2027-02-01',
        source: 'docs/no-owner.md',
      },
    ],
    { asOf: '2026-12-20', requireOwner: true }
  );
  const downgradedFinding = signReceipt({
    version: missingOwnerBase.version,
    scope: 'pre-pack',
    ok: true,
    asOf: missingOwnerBase.asOf,
    policy: missingOwnerBase.policy,
    summary: {
      ...missingOwnerBase.summary,
      errors: 0,
      warnings: 1,
    },
    entries: missingOwnerBase.entries,
    findings: [
      {
        ...missingOwnerBase.findings[0],
        severity: 'warning',
      },
    ],
  });
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(downgradedFinding),
    /missing-owner finding mismatch/
  );

  const extraFinding = signReceipt({
    version: base.version,
    scope: 'pre-pack',
    ok: false,
    asOf: base.asOf,
    policy: base.policy,
    summary: {
      ...base.summary,
      errors: 2,
    },
    entries: base.entries,
    findings: [
      ...base.findings,
      {
        ...base.findings[0],
      },
    ],
  });
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(extraFinding),
    /unexpected extra findings/
  );

  const outOfOrder = signReceipt({
    version: base.version,
    scope: 'pre-pack',
    ok: true,
    asOf: base.asOf,
    policy: base.policy,
    summary: {
      checked: 2,
      fresh: 2,
      expiring: 0,
      expired: 0,
      invalidReviewBy: 0,
      missingReviewBy: 0,
      missingOwner: 0,
      missingSource: 0,
      errors: 0,
      warnings: 0,
    },
    entries: [
      {
        subjectId: 'b',
        kind: 'source',
        path: 'b.md',
        claimId: null,
        reviewBy: '2027-02-01',
        owner: 'ops',
        source: 'b.md',
        daysRemaining: 43,
        status: 'fresh',
      },
      {
        subjectId: 'a',
        kind: 'source',
        path: 'a.md',
        claimId: null,
        reviewBy: '2027-02-01',
        owner: 'ops',
        source: 'a.md',
        daysRemaining: 43,
        status: 'fresh',
      },
    ],
    findings: [],
  });
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(outOfOrder),
    /out of canonical order/
  );
});

test('freshness functions read intrinsic TypedArray slots, guard array mutation, and reject prototype-stripped exotic objects', () => {
  const image = createKnowledgeImageV5({
    actor: 'knolo-box',
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'source: docs/a.md\nowner: ops\nreview_by: 2027-02-01\n\nBody.'
        ),
        meta: { scope: 'docs', path: 'docs/a.md' },
      },
    ],
  });

  const decoy = new Uint8Array(image.bytes.byteLength);
  const poisonedView = new Uint8Array(image.bytes);
  Object.defineProperty(poisonedView, 'buffer', { value: decoy.buffer });
  Object.defineProperty(poisonedView, 'byteOffset', { value: 1234 });
  Object.defineProperty(poisonedView, 'byteLength', { value: 0 });

  const receipt = checkKnowledgeImageFreshnessV5(poisonedView, {
    asOf: '2026-12-20',
  });
  assert.equal(receipt.pack?.stateRoot, image.stateRoot);
  assert.equal(
    verifyKnowledgeFreshnessReceiptV1(receipt, poisonedView).replayedImage,
    true
  );

  const mutatingEntries = [
    {
      id: 'first',
      reviewBy: '2027-02-01',
      owner: 'ops',
      source: 'docs/a.md',
    },
  ];
  Object.defineProperty(mutatingEntries, 0, {
    enumerable: true,
    get() {
      mutatingEntries.push({
        id: 'second',
        reviewBy: '2027-02-01',
        owner: 'ops',
        source: 'docs/b.md',
      });
      return {
        id: 'first',
        reviewBy: '2027-02-01',
        owner: 'ops',
        source: 'docs/a.md',
      };
    },
  });
  assert.throws(
    () =>
      checkKnowledgeFreshnessEntriesV1(mutatingEntries, {
        asOf: '2026-12-20',
      }),
    /mutated/
  );

  const exotics = [
    Object.setPrototypeOf(new Map(), null),
    Object.setPrototypeOf(new Date('2026-01-01T00:00:00Z'), null),
    Object.setPrototypeOf(new Error('forged'), null),
    Object.setPrototypeOf(Promise.resolve(), null),
    Object.setPrototypeOf(Promise.resolve(), Object.prototype),
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    { [Symbol.toStringTag]: 'Map', asOf: '2026-12-20' },
  ];
  for (const bad of exotics) {
    assert.throws(
      () => checkKnowledgeFreshnessEntriesV1([], bad),
      /plain object/
    );
  }
  const revocable = Proxy.revocable({ asOf: '2026-12-20' }, {});
  revocable.revoke();
  assert.throws(
    () => checkKnowledgeFreshnessEntriesV1([], revocable.proxy),
    /plain object/
  );
});
