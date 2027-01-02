import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkKnowledgeImageFreshnessV5,
  createKnowledgeImageV5,
  verifyKnowledgeFreshnessReceiptV1,
} from '../dist/index.js';

const encoder = new TextEncoder();

test('checkKnowledgeImageFreshnessV5 flags all passages of an expired document split across chunks sharing meta.path', () => {
  const image = createKnowledgeImageV5({
    actor: 'knolo-box',
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          [
            '---',
            'review_by: 2026-01-15',
            'owner: security-team',
            'source: handbook/auth.md',
            '---',
            '# Authentication Policy',
            'Tokens expire after 1 hour.',
          ].join('\n')
        ),
        meta: { path: 'docs/auth.md', locator: 'docs/auth.md#L1-L20' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode(
          '## Key Rotation\nRotate signing keys every 90 days.'
        ),
        meta: { path: 'docs/auth.md', locator: 'docs/auth.md#L21-L40' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode(
          '## Revocation\nRevoked keys are rejected immediately.'
        ),
        meta: { path: 'docs/auth.md', locator: 'docs/auth.md#L41-L60' },
      },
    ],
  });

  const receipt = checkKnowledgeImageFreshnessV5(image.bytes, {
    asOf: '2026-12-20',
  });

  assert.equal(receipt.ok, false);
  assert.equal(receipt.summary.checked, 3);
  assert.equal(receipt.summary.expired, 3);
  assert.equal(receipt.summary.missingReviewBy, 0);
  assert.equal(receipt.summary.missingOwner, 0);
  assert.equal(receipt.summary.missingSource, 0);
  for (const entry of receipt.entries) {
    assert.equal(entry.status, 'expired');
    assert.equal(entry.reviewBy, '2026-01-15');
    assert.equal(entry.owner, 'security-team');
    assert.equal(entry.source, 'handbook/auth.md');
  }

  const verified = verifyKnowledgeFreshnessReceiptV1(receipt, image.bytes);
  assert.equal(verified.ok, true);
  assert.equal(verified.replayedImage, true);
});

test('checkKnowledgeImageFreshnessV5 passes fresh multi-passage documents without false missing-owner/source errors', () => {
  const image = createKnowledgeImageV5({
    actor: 'knolo-box',
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          '---\nreview_by: 2027-06-01\nowner: platform\nsource: docs/sla.md\n---\n# SLA\n99.9% uptime.'
        ),
        meta: { path: 'docs/sla.md', locator: 'docs/sla.md#L1-L10' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('## Credits\nService credits apply below 99.9%.'),
        meta: { path: 'docs/sla.md', locator: 'docs/sla.md#L11-L20' },
      },
    ],
  });

  const receipt = checkKnowledgeImageFreshnessV5(image.bytes, {
    asOf: '2026-12-20',
  });

  assert.equal(receipt.ok, true);
  assert.equal(receipt.summary.checked, 2);
  assert.equal(receipt.summary.fresh, 2);
  assert.equal(receipt.summary.errors, 0);
  assert.equal(receipt.summary.warnings, 0);
});

test('checkKnowledgeImageFreshnessV5 inherits freshness metadata from source object via meta.sourceObject while respecting chunk overrides', () => {
  const sourceImage = createKnowledgeImageV5({
    actor: 'migrator',
    objects: [
      {
        kind: 'source',
        bytes: encoder.encode(
          '---\nreview_by: 2026-02-01\nowner: legal\nsource: policy/terms.md\n---\nFull document body.'
        ),
        meta: { docId: 'terms.md' },
      },
    ],
  });
  const sourceId = sourceImage.objects[0].id;

  const image = createKnowledgeImageV5({
    baseImage: sourceImage,
    actor: 'migrator',
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('Passage without frontmatter.'),
        meta: { sourceObject: sourceId, docId: 'terms.md' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode(
          '---\nreview_by: 2027-08-01\n---\nPassage with explicit newer review_by.'
        ),
        meta: { sourceObject: sourceId, docId: 'terms.md' },
      },
    ],
  });

  const receipt = checkKnowledgeImageFreshnessV5(image.bytes, {
    asOf: '2026-12-20',
  });

  assert.equal(receipt.ok, false);
  assert.equal(receipt.summary.checked, 3);
  // source + unannotated chunk are expired; overridden chunk is fresh
  assert.equal(receipt.summary.expired, 2);
  assert.equal(receipt.summary.fresh, 1);
  assert.equal(receipt.summary.missingOwner, 0);
  assert.equal(receipt.summary.missingSource, 0);
});
