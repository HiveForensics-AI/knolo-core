import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkKnowledgeFreshnessEntriesV1,
  checkKnowledgeImageFreshnessV5,
  createKnowledgeImageV5,
  extractFreshnessMetadataFromText,
  verifyKnowledgeFreshnessReceiptV1,
} from '../dist/index.js';

const encoder = new TextEncoder();

test('extractFreshnessMetadataFromText accepts trailing spaces or tabs on YAML frontmatter delimiters', () => {
  const trailingSpaceOpenAndClose = [
    '---   ',
    'title: Refund Policy',
    'review_by: 2025-11-30',
    'owner: support-ops',
    'source: handbook/refunds.md',
    '---\t ',
    '',
    'Refunds apply within 30 days.',
  ].join('\r\n');

  assert.deepEqual(
    extractFreshnessMetadataFromText(`\uFEFF${trailingSpaceOpenAndClose}`),
    {
      reviewBy: '2025-11-30',
      owner: 'support-ops',
      source: 'handbook/refunds.md',
    }
  );
});

test('extractFreshnessMetadataFromText scans past non-delimiter lines starting with --- before the real closing delimiter', () => {
  const md = [
    '---',
    'title: Migration Notes',
    '---not-a-closing-delimiter',
    'review_by: 2025-10-01',
    'owner: platform-eng',
    'source: docs/migration.md',
    'claim_id: mig-01',
    '---',
    '',
    'Body text.',
  ].join('\n');

  assert.deepEqual(extractFreshnessMetadataFromText(md), {
    reviewBy: '2025-10-01',
    owner: 'platform-eng',
    source: 'docs/migration.md',
    claimId: 'mig-01',
  });
});

test('extractFreshnessMetadataFromText accepts YAML 1.2 document-end (...) closing delimiter', () => {
  const md = [
    '---',
    'review_by: 2026-01-15',
    'owner: security-team',
    'source: policies/keys.md',
    '...  ',
    '',
    'Rotate keys every 90 days.',
  ].join('\n');

  assert.deepEqual(extractFreshnessMetadataFromText(md), {
    reviewBy: '2026-01-15',
    owner: 'security-team',
    source: 'policies/keys.md',
  });

  // Unclosed frontmatter must still fail closed and return no metadata.
  const unclosed = [
    '---',
    'review_by: 2026-01-15',
    'owner: security-team',
  ].join('\n');
  assert.deepEqual(extractFreshnessMetadataFromText(unclosed), {});
});

test('extractFreshnessMetadataFromText flags conflicting duplicate review_by or reviewBy keys in frontmatter', () => {
  const conflictingSnake = [
    '---',
    'review_by: 2025-01-01',
    'owner: ops',
    'source: runbooks/cache.md',
    'review_by: 2027-06-01',
    '---',
    '',
    'Cache invalidation steps.',
  ].join('\n');

  const extractedSnake = extractFreshnessMetadataFromText(conflictingSnake);
  assert.equal(extractedSnake.reviewBy, undefined);
  assert.match(
    extractedSnake.invalidReviewByDetail ?? '',
    /conflicting duplicate review_by/i
  );

  const conflictingCamel = [
    '---',
    'reviewBy: 2025-01-01',
    'reviewBy: 2027-06-01',
    'owner: ops',
    'source: runbooks/cache.md',
    '---',
  ].join('\n');

  const extractedCamel = extractFreshnessMetadataFromText(conflictingCamel);
  assert.equal(extractedCamel.reviewBy, undefined);
  assert.match(
    extractedCamel.invalidReviewByDetail ?? '',
    /conflicting duplicate reviewBy/i
  );

  // Repeating the identical review_by value is not a conflict.
  const identicalRepeat = [
    '---',
    'review_by: 2027-06-01',
    'review_by: 2027-06-01',
    'owner: ops',
    'source: runbooks/cache.md',
    '---',
  ].join('\n');

  assert.deepEqual(extractFreshnessMetadataFromText(identicalRepeat), {
    reviewBy: '2027-06-01',
    owner: 'ops',
    source: 'runbooks/cache.md',
  });
});

test('checkKnowledgeImageFreshnessV5 catches expired and conflicting frontmatter in V5 images and replays cleanly', () => {
  const expiredDoc = [
    '--- ',
    'review_by: 2025-12-01',
    'owner: billing',
    'source: docs/pricing.md',
    '--- ',
    '',
    'Legacy pricing tier.',
  ].join('\n');

  const conflictDoc = [
    '---',
    'review_by: 2025-01-01',
    'review_by: 2027-12-31',
    'owner: billing',
    'source: docs/tiers.md',
    '...',
    '',
    'Conflicting review schedule.',
  ].join('\n');

  const image = createKnowledgeImageV5({
    actor: 'freshness-frontmatter-test',
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(expiredDoc),
        meta: { path: 'docs/pricing.md' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode(conflictDoc),
        meta: { path: 'docs/tiers.md' },
      },
    ],
  });

  const receipt = checkKnowledgeImageFreshnessV5(image.bytes, {
    asOf: '2026-12-26',
  });

  assert.equal(receipt.ok, false);
  assert.equal(receipt.summary.checked, 2);
  assert.equal(receipt.summary.expired, 1);
  assert.equal(receipt.summary.invalidReviewBy, 1);
  assert.equal(receipt.summary.missingReviewBy, 0);
  assert.equal(receipt.summary.missingOwner, 0);
  assert.equal(receipt.summary.missingSource, 0);

  const prePack = checkKnowledgeFreshnessEntriesV1(
    [
      { id: 'docs/pricing.md', path: 'docs/pricing.md', text: expiredDoc },
      { id: 'docs/tiers.md', path: 'docs/tiers.md', text: conflictDoc },
    ],
    { asOf: '2026-12-26' }
  );
  assert.equal(prePack.ok, false);
  assert.equal(prePack.summary.expired, 1);
  assert.equal(prePack.summary.invalidReviewBy, 1);

  const verified = verifyKnowledgeFreshnessReceiptV1(receipt, image.bytes);
  assert.equal(verified.ok, true);
  assert.equal(verified.receiptOk, false);
  assert.equal(verified.replayedImage, true);
});
