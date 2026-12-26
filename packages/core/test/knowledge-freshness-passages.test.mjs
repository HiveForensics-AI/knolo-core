import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkKnowledgeFreshnessEntriesV1,
  checkKnowledgeImageFreshnessV5,
  createKnowledgeImageV5,
  extractFreshnessMetadataFromText,
  verifyKnowledgeFreshnessReceiptV1,
} from '../dist/index.js';

const utf8 = (text) => new TextEncoder().encode(text);
const refund = [
  '---\nowner: billing\nsource: https://example.com/refunds\nreview_by: 2026-11-30\n---',
  '# Refunds',
  '## Cards\n\nPaid within 10 days.',
];

/** Passages as knolo-box writes them: a citation header, then the text. */
function passages(path, texts, header = '') {
  return texts.map((text, i) => ({
    kind: 'chunk',
    bytes: utf8(`source: ${path}\nlocator: part ${i + 1}${header}\n\n${text}`),
    meta: { path, locator: `part ${i + 1}` },
  }));
}

function check(objects, options = {}) {
  const { bytes } = createKnowledgeImageV5({ objects });
  const receipt = checkKnowledgeImageFreshnessV5(bytes, {
    asOf: '2026-12-25',
    ...options,
  });
  verifyKnowledgeFreshnessReceiptV1(receipt, bytes);
  return receipt;
}

test('an expired document stays expired after it is split into passages', () => {
  const file = checkKnowledgeFreshnessEntriesV1(
    [{ id: 'refund.md', text: refund.join('\n\n') }],
    { asOf: '2026-12-25', requireOwner: false }
  );
  assert.equal(file.ok, false);

  const receipt = check(passages('refund.md', refund), { requireOwner: false });
  assert.equal(receipt.ok, false);
  assert.equal(receipt.entries.length, 3);
  for (const entry of receipt.entries) {
    assert.equal(entry.status, 'expired');
    assert.equal(entry.reviewBy, '2026-11-30');
    assert.equal(entry.owner, 'billing');
    assert.equal(entry.path, 'refund.md');
  }
});

test('front matter counts for the passages of its own document only', () => {
  const receipt = check([
    ...passages('refund.md', refund),
    ...passages('notes.md', ['No front matter.']),
  ]);
  const notes = receipt.entries.filter((entry) => entry.path === 'notes.md');
  assert.deepEqual(
    notes.map(({ status, owner, source }) => [status, owner, source]),
    [['missing-review-by', null, 'notes.md']]
  );
  assert.equal(receipt.summary.expired, 3);
});

test('what a passage declares itself comes before its document', () => {
  const [first] = passages('refund.md', refund);
  const [reviewed] = passages(
    'refund.md',
    ['Reviewed on its own.'],
    '\nowner: legal\nreview_by: 2027-06-01'
  );
  const receipt = check([first, reviewed]);
  assert.deepEqual(
    receipt.entries.map(({ status, owner }) => `${owner} ${status}`).sort(),
    ['billing expired', 'legal fresh']
  );
});

test('a chunk is reviewed with the source object that it names', () => {
  const source = {
    kind: 'source',
    bytes: utf8('Refunds. Cards are paid within 10 days.'),
    meta: { owner: 'billing', source: 'crm', review_by: '2027-06-01' },
  };
  const [{ id }] = createKnowledgeImageV5({ objects: [source] }).objects;
  const chunk = {
    kind: 'chunk',
    bytes: utf8('Cards are paid within 10 days.'),
    meta: { sourceObject: id },
  };
  const receipt = check([source, chunk]);
  assert.equal(receipt.ok, true);
  assert.equal(receipt.summary.fresh, 2);
});

test('a claims object with a list of claims is still reviewed', () => {
  const claims = [
    { id: 'a', owner: 'x', source: 'y', review_by: '2026-01-01' },
  ];
  const receipt = check([
    {
      kind: 'claims',
      bytes: utf8(JSON.stringify({ claims })),
      meta: { encoding: 'json' },
    },
  ]);
  assert.deepEqual(
    receipt.entries.map(({ claimId, status }) => [claimId, status]),
    [['a', 'expired']]
  );
});

test('front matter is read below a citation header', () => {
  assert.deepEqual(
    extractFreshnessMetadataFromText(
      `source: refund.md\nlocator: lines 1-6\n\n${refund[0]}`
    ),
    {
      reviewBy: '2026-11-30',
      owner: 'billing',
      source: 'https://example.com/refunds',
    }
  );
});
