import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KNOWLEDGE_FRESHNESS_RECEIPT_VERSION,
  canonicalCbor,
  checkKnowledgeFreshnessEntriesV1,
  checkKnowledgeImageFreshnessV5,
  createKnowledgeImageV5,
  digestDomain,
  extractFreshnessMetadataFromText,
  parseIsoCalendarDate,
  summarizeKnowledgeObjectFreshnessV5,
  verifyKnowledgeFreshnessReceiptV1,
} from '../dist/index.js';

const encoder = new TextEncoder();

test('an object review matches a one-object image audit, without emitting a receipt', () => {
  const cases = [
    {
      kind: 'chunk',
      bytes: encoder.encode('A winter schedule.'),
      meta: { review_by: '2028-02-29', owner: 'desk', source: 'winter' },
    },
    {
      kind: 'source',
      bytes: encoder.encode('---\r\nreview_by: 2028-02-30\r\n---\r\nBody'),
      meta: {},
    },
    {
      kind: 'claims',
      bytes: encoder.encode(
        JSON.stringify({
          owner: 'desk',
          source: 'calendar',
          review_by: '2028-02-29',
          claims: [
            { id: 'weekday' },
            { id: 'weekend', review_by: '2028-03-15' },
            { id: 'holiday', review_by: '2028-02-28' },
          ],
        })
      ),
      meta: {},
    },
  ];
  for (const input of cases) {
    const image = createKnowledgeImageV5({ objects: [input] });
    for (const asOf of ['2028-02-15', '2028-02-29', '2028-03-01']) {
      const full = checkKnowledgeImageFreshnessV5(image.bytes, { asOf });
      assert.deepEqual(
        summarizeKnowledgeObjectFreshnessV5(image.objects[0], asOf),
        { asOf, expiringWithinDays: 14, summary: full.summary }
      );
    }
  }
});

test('an object review distinguishes unsupported kinds from missing dates', () => {
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'chunk', bytes: encoder.encode('Undated'), meta: {} },
      { kind: 'metadata', bytes: encoder.encode('{}'), meta: {} },
    ],
  });
  for (const object of image.objects) {
    const { summary } = summarizeKnowledgeObjectFreshnessV5(
      object,
      '2028-02-29'
    );
    if (object.kind === 'metadata') assert.equal(summary, null);
    else assert.equal(summary.missingReviewBy, 1);
    assert.throws(
      () => summarizeKnowledgeObjectFreshnessV5(object, '2027-02-29'),
      /valid YYYY-MM-DD/
    );
  }
});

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
