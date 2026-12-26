import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KNOWLEDGE_FRESHNESS_RECEIPT_VERSION,
  buildPack,
  canonicalCbor,
  checkKnowledgeFreshnessEntriesV1,
  checkKnowledgeImageFreshnessV5,
  createKnowledgeImageV5,
  digestDomain,
  extractFreshnessMetadataFromText,
  migrateV4ToV5,
  mountKnowledgeImageV5,
  parseIsoCalendarDate,
  verifyKnowledgeFreshnessReceiptV1,
} from '../dist/index.js';

const encoder = new TextEncoder();

test('parseIsoCalendarDate validates real calendar dates including leap years', () => {
  assert.equal(typeof parseIsoCalendarDate('2026-12-20'), 'number');
  assert.equal(typeof parseIsoCalendarDate('2024-02-29'), 'number');
  assert.equal(parseIsoCalendarDate('2026-02-29'), null);
  assert.equal(parseIsoCalendarDate('2026-02-30'), null);
  assert.equal(parseIsoCalendarDate('2026-13-01'), null);
  assert.equal(parseIsoCalendarDate('2026-00-10'), null);
  assert.equal(parseIsoCalendarDate('2026-1-5'), null);
  assert.equal(parseIsoCalendarDate('2026-12-20T00:00:00Z'), null);
});

test('extractFreshnessMetadataFromText parses YAML frontmatter and Knolo citation headers', () => {
  const md = [
    '---',
    'title: Holiday Promo',
    'review_by: "2026-11-30"',
    "owner: 'pricing-team'",
    'source: https://shop.example/pricing # canonical',
    'claim_id: promo-black-friday',
    '---',
    '',
    '20% off annual plans.',
  ].join('\r\n');

  assert.deepEqual(extractFreshnessMetadataFromText(md), {
    reviewBy: '2026-11-30',
    owner: 'pricing-team',
    source: 'https://shop.example/pricing',
    claimId: 'promo-black-friday',
  });

  const citationChunk = [
    'source: policies/refund.md',
    'locator: lines 1-12',
    'owner: support-ops',
    'review_by: 2027-01-15',
    '',
    'Refunds are honored within 30 days.',
  ].join('\n');

  assert.deepEqual(extractFreshnessMetadataFromText(citationChunk), {
    reviewBy: '2027-01-15',
    owner: 'support-ops',
    source: 'policies/refund.md',
  });
});

test('checkKnowledgeFreshnessEntriesV1 flags expired, expiring-soon, missing owner, missing source, and invalid dates deterministically', () => {
  const entries = [
    {
      id: 'docs/refund-policy.md',
      path: 'docs/refund-policy.md',
      text: '---\nreview_by: 2027-03-01\nsource: handbook/refunds.md\n---\nRefunds within 30 days.',
    },
    {
      id: 'docs/discount.md',
      path: 'docs/discount.md',
      text: '---\nreview_by: 2026-11-30\nowner: sales\nsource: promos/november.md\n---\n25% off.',
    },
    {
      id: 'docs/shipping.md',
      path: 'docs/shipping.md',
      text: '---\nreview_by: 2026-12-28\nowner: ops\nsource: handbook/shipping.md\n---\nFree shipping.',
    },
    {
      id: 'docs/bad-date.md',
      path: 'docs/bad-date.md',
      text: '---\nreview_by: 2026-02-30\nowner: ops\n---\nBroken date.',
    },
    {
      id: 'docs/fresh.md',
      path: 'docs/fresh.md',
      text: '---\nreview_by: 2027-06-01\nowner: legal\nsource: handbook/terms.md\n---\nCurrent.',
    },
  ];

  const receiptA = checkKnowledgeFreshnessEntriesV1(entries, {
    asOf: '2026-12-20',
    expiringWithinDays: 14,
  });
  const receiptB = checkKnowledgeFreshnessEntriesV1([...entries].reverse(), {
    asOf: '2026-12-20',
    expiringWithinDays: 14,
  });

  assert.equal(receiptA.version, KNOWLEDGE_FRESHNESS_RECEIPT_VERSION);
  assert.equal(receiptA.scope, 'pre-pack');
  assert.equal(receiptA.ok, false);
  assert.deepEqual(receiptA, receiptB);
  assert.equal(receiptA.receiptDigest, receiptB.receiptDigest);

  assert.deepEqual(receiptA.summary, {
    checked: 5,
    fresh: 2,
    expiring: 1,
    expired: 1,
    invalidReviewBy: 1,
    missingReviewBy: 0,
    missingOwner: 1,
    missingSource: 1,
    errors: 4,
    warnings: 1,
  });

  const verified = verifyKnowledgeFreshnessReceiptV1(receiptA);
  assert.equal(verified.ok, true);
  assert.equal(verified.receiptOk, false);
  assert.equal(verified.replayedImage, false);
});

test('policy flags control missing review_by, expiring-soon, owner, and source severity', () => {
  const entries = [
    {
      id: 'docs/unannotated.md',
      path: 'docs/unannotated.md',
      text: 'Plain note without metadata.',
    },
    {
      id: 'docs/soon.md',
      path: 'docs/soon.md',
      reviewBy: '2026-12-25',
      owner: 'ops',
      source: 'docs/soon.md',
    },
  ];

  const lenient = checkKnowledgeFreshnessEntriesV1(entries, {
    asOf: '2026-12-20',
    expiringWithinDays: 7,
    requireOwner: false,
    requireSource: false,
    requireReviewBy: false,
    failOnExpiring: false,
  });
  assert.equal(lenient.ok, true);
  assert.equal(lenient.summary.errors, 0);
  assert.equal(lenient.summary.warnings, 4);

  const strict = checkKnowledgeFreshnessEntriesV1(entries, {
    asOf: '2026-12-20',
    expiringWithinDays: 7,
    requireOwner: false,
    requireSource: false,
    requireReviewBy: true,
    failOnExpiring: true,
  });
  assert.equal(strict.ok, false);
  assert.equal(strict.summary.errors, 2);
});

test('checkKnowledgeImageFreshnessV5 binds pack pin and verifies via image replay', () => {
  const image = createKnowledgeImageV5({
    actor: 'knolo-box',
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'source: policies/refund.md\nlocator: lines 1-3\nowner: support-ops\nreview_by: 2027-02-01\n\nRefunds within 30 days.'
        ),
        meta: { scope: 'docs', path: 'policies/refund.md' },
      },
      {
        kind: 'claims',
        bytes: encoder.encode(
          JSON.stringify({
            owner: 'pricing-team',
            source: 'catalog/prices.json',
            claims: [
              { id: 'c-1', review_by: '2027-01-31', text: 'Pro plan $29/mo' },
              {
                id: 'c-2',
                review_by: '2026-12-01',
                text: 'November promo 20% off',
              },
            ],
          })
        ),
        meta: { path: 'catalog/prices.json' },
      },
      {
        kind: 'metadata',
        bytes: encoder.encode(JSON.stringify({ generator: 'test' })),
        meta: {},
      },
    ],
  });

  const receipt = checkKnowledgeImageFreshnessV5(image.bytes, {
    asOf: '2026-12-20',
    expiringWithinDays: 14,
  });
  assert.equal(receipt.scope, 'v5-image');
  assert.equal(receipt.ok, false);
  assert.equal(receipt.pack?.stateRoot, image.stateRoot);
  assert.equal(receipt.summary.checked, 3);
  assert.equal(receipt.summary.fresh, 2);
  assert.equal(receipt.summary.expired, 1);

  const verified = verifyKnowledgeFreshnessReceiptV1(receipt, image.bytes);
  assert.equal(verified.ok, true);
  assert.equal(verified.replayedImage, true);
  assert.equal(verified.pack?.stateRoot, image.stateRoot);

  const alteredImage = createKnowledgeImageV5({
    actor: 'knolo-box',
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'source: policies/refund.md\nowner: support-ops\nreview_by: 2027-02-01\n\nUpdated text.'
        ),
        meta: { scope: 'docs', path: 'policies/refund.md' },
      },
    ],
  });
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1(receipt, alteredImage.bytes),
    /byte digest mismatch/
  );
});

test('a migrated V4 pack is reviewed by its documents, not by its derived claim graph', async () => {
  const migrate = async (reviewBy) => {
    const pack = await buildPack([
      {
        id: 'refunds.md',
        text: `---\nowner: billing\nsource: https://example.com/refunds\nreview_by: ${reviewBy}\n---\n\nThe refund window is 30 days.`,
      },
    ]);
    return (await migrateV4ToV5(pack)).image;
  };
  const options = { asOf: '2026-12-20', requireReviewBy: true };

  const current = await migrate('2027-05-01');
  assert.ok(
    mountKnowledgeImageV5(current).objects.some(({ kind }) => kind === 'claims')
  );
  const receipt = checkKnowledgeImageFreshnessV5(current, options);
  assert.deepEqual(receipt.findings, []);
  assert.equal(receipt.ok, true);
  assert.deepEqual(
    receipt.entries.map(({ kind, status }) => `${kind} ${status}`).sort(),
    ['chunk fresh', 'source fresh']
  );
  assert.equal(verifyKnowledgeFreshnessReceiptV1(receipt, current).ok, true);

  const old = checkKnowledgeImageFreshnessV5(
    await migrate('2026-05-01'),
    options
  );
  assert.equal(old.ok, false);
  assert.equal(old.summary.expired, 2);
});

test('a claims object that states a review or a text is still checked', () => {
  const graph = { version: 1, nodes: [], edges: [] };
  const claims = (payload, meta = {}) => ({
    kind: 'claims',
    bytes: encoder.encode(JSON.stringify(payload)),
    meta,
  });
  const { bytes } = createKnowledgeImageV5({
    actor: 'editor',
    objects: [
      claims({ ...graph, owner: 'a', source: 'a', review_by: '2026-01-01' }),
      claims(graph, { owner: 'b', source: 'b', review_by: '2026-01-01' }),
      claims({ ...graph, text: 'Pro plan $29/mo' }),
    ],
  });
  const receipt = checkKnowledgeImageFreshnessV5(bytes, {
    asOf: '2026-12-20',
  });
  assert.deepEqual(
    receipt.entries.map(({ owner, status }) => `${owner} ${status}`).sort(),
    ['a expired', 'b expired', 'null missing-review-by']
  );
});

test('verifyKnowledgeFreshnessReceiptV1 fails closed on tampering and malformed inputs', () => {
  const receipt = checkKnowledgeFreshnessEntriesV1(
    [
      {
        id: 'docs/ok.md',
        path: 'docs/ok.md',
        reviewBy: '2027-05-01',
        owner: 'eng',
        source: 'docs/ok.md',
      },
    ],
    { asOf: '2026-12-20' }
  );

  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1({ ...receipt, ok: false }),
    /digest mismatch/
  );
  assert.throws(
    () => verifyKnowledgeFreshnessReceiptV1({ ...receipt, extra: true }),
    /unknown field/
  );
  assert.throws(
    () =>
      verifyKnowledgeFreshnessReceiptV1(
        JSON.parse('{"__proto__":{"polluted":true}}')
      ),
    /__proto__/
  );

  const emptyPolicyBody = {
    version: receipt.version,
    scope: receipt.scope,
    ok: receipt.ok,
    asOf: receipt.asOf,
    policy: {},
    summary: receipt.summary,
    entries: receipt.entries,
    findings: receipt.findings,
  };
  assert.throws(
    () =>
      verifyKnowledgeFreshnessReceiptV1({
        ...emptyPolicyBody,
        receiptDigest: digestDomain(
          KNOWLEDGE_FRESHNESS_RECEIPT_VERSION,
          canonicalCbor(emptyPolicyBody)
        ),
      }),
    /missing field/
  );

  const injectedAsOfPolicyBody = {
    ...emptyPolicyBody,
    policy: { ...receipt.policy, asOf: '2026-01-01' },
  };
  assert.throws(
    () =>
      verifyKnowledgeFreshnessReceiptV1({
        ...injectedAsOfPolicyBody,
        receiptDigest: digestDomain(
          KNOWLEDGE_FRESHNESS_RECEIPT_VERSION,
          canonicalCbor(injectedAsOfPolicyBody)
        ),
      }),
    /unknown field: asOf/
  );
});

test('freshness functions reject detached buffers, sparse arrays, -0, conflicting review_by, and non-plain options', () => {
  const sparse = [];
  sparse[1] = { id: 'a' };
  assert.throws(
    () => checkKnowledgeFreshnessEntriesV1(sparse, { asOf: '2026-12-20' }),
    /sparse array/
  );
  assert.throws(
    () =>
      checkKnowledgeFreshnessEntriesV1([], {
        asOf: '2026-12-20',
        expiringWithinDays: -0,
      }),
    /expiringWithinDays/
  );
  assert.throws(
    () =>
      checkKnowledgeFreshnessEntriesV1([], {
        asOf: '2026-02-30',
      }),
    /calendar date/
  );
  assert.throws(
    () =>
      checkKnowledgeFreshnessEntriesV1(
        [],
        Object.create({ asOf: '2026-12-20' })
      ),
    /plain object/
  );

  const conflict = checkKnowledgeFreshnessEntriesV1(
    [
      {
        id: 'docs/conflict.md',
        meta: {
          review_by: '2027-01-01',
          reviewBy: '2027-02-01',
          owner: 'ops',
          source: 'docs/conflict.md',
        },
      },
    ],
    { asOf: '2026-12-20' }
  );
  assert.equal(conflict.ok, false);
  assert.equal(conflict.entries[0].status, 'invalid-review-by');

  const ab = new ArrayBuffer(16);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(
    () => checkKnowledgeImageFreshnessV5(ab, { asOf: '2026-12-20' }),
    /detached/
  );
});
