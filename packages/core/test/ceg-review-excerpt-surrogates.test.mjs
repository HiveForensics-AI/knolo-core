import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  createCegSource,
  openEvidenceCatalog,
  renderCegReview,
  reviewCegSource,
} from '../dist/experimental/kar/authoring/index.js';

const LIMIT = 160;
const encoder = new TextEncoder();

function excerptFor(text) {
  const image = createKnowledgeImageV5({
    actor: 'ceg-review-excerpt-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(text),
        meta: { source: 'contract.md', namespace: 'legal' },
      },
    ],
  });
  const opened = openEvidenceCatalog(image.bytes);
  assert.equal(opened.ok, true);
  const built = createCegSource()
    .concept('contract', { label: 'Enterprise contract' })
    .concept('cancel', { label: 'Cancellation' })
    .evidence('clause', { source: 'contract.md', namespace: 'legal' })
    .relation('contract', 'prohibits', 'cancel')
    .bind('cancel', { evidence: 'clause', requirements: ['cancel-barred'] })
    .requirement('cancel-barred')
    .build();
  assert.deepEqual(built.diagnostics, []);
  const review = reviewCegSource(built.source, opened.catalog);
  assert.equal(review.bindings.length, 1);
  return { review, excerpt: review.bindings[0].excerpt };
}

// True when the JSON text holds a \u escape for a surrogate that is not part of a pair.
function hasLoneSurrogateEscape(json) {
  for (let i = 0; i < json.length - 5; i++) {
    // A doubled backslash is an escaped backslash, not the start of an escape.
    if (json[i] === '\\' && json[i + 1] === '\\') {
      i += 1;
      continue;
    }
    if (json[i] !== '\\' || json[i + 1] !== 'u') continue;
    const unit = Number.parseInt(json.slice(i + 2, i + 6), 16);
    if (!(unit >= 0xd800 && unit <= 0xdfff)) continue;
    if (unit <= 0xdbff) {
      const next = json.slice(i + 6, i + 12);
      const low =
        next.startsWith('\\u') && /^[0-9a-fA-F]{4}$/.test(next.slice(2))
          ? Number.parseInt(next.slice(2), 16)
          : -1;
      if (low >= 0xdc00 && low <= 0xdfff) {
        // Skip both escapes of the pair: the loop adds one more.
        i += 11;
        continue;
      }
    }
    return true;
  }
  return false;
}

// The excerpt, the review after a JSON round trip, the review JSON and the rendered review are well formed.
function assertReviewWellFormed(review) {
  assert.equal(review.bindings[0].excerpt.isWellFormed(), true);
  assert.equal(
    JSON.parse(JSON.stringify(review)).bindings[0].excerpt.isWellFormed(),
    true
  );
  assert.equal(hasLoneSurrogateEscape(JSON.stringify(review)), false);
  assert.equal(renderCegReview(review).isWellFormed(), true);
}

test('the lone surrogate escape check tells lone escapes from pairs', () => {
  // JSON text, written here with \\u so that each case is the escape itself.
  assert.equal(hasLoneSurrogateEscape('"\\ud83d"'), true);
  assert.equal(hasLoneSurrogateEscape('"\\udc00"'), true);
  assert.equal(hasLoneSurrogateEscape('"\\ud83d\\u0041"'), true);
  assert.equal(hasLoneSurrogateEscape('"\\ud83d\\ude00\\udc00"'), true);
  assert.equal(hasLoneSurrogateEscape('"\\ud83d\\ude00"'), false);
  assert.equal(
    hasLoneSurrogateEscape('"\\ud800\\udc00 and \\ud83d\\ude01"'),
    false
  );
  // An escaped backslash followed by text is not an escape.
  assert.equal(hasLoneSurrogateEscape('"\\\\ud83d"'), false);
  assert.equal(hasLoneSurrogateEscape('"plain \\u00e9"'), false);
  assert.equal(hasLoneSurrogateEscape(''), false);
});

test('an emoji across the excerpt limit does not leave a lone surrogate', () => {
  const { review, excerpt } = excerptFor(
    'x'.repeat(LIMIT - 1) + '\u{1F600} and more text'
  );
  assert.equal(excerpt.length, LIMIT - 1);
  assert.equal(excerpt, 'x'.repeat(LIMIT - 1));
  assertReviewWellFormed(review);
});

test('two emojis in a row across the excerpt limit stay well formed', () => {
  const { review, excerpt } = excerptFor(
    'x'.repeat(LIMIT - 1) + '\u{1F600}\u{1F601} tail'
  );
  assert.equal(excerpt.length, LIMIT - 1);
  assertReviewWellFormed(review);
});

test('other astral characters across the excerpt limit stay well formed', () => {
  for (const char of ['\u{10437}', '\u{20000}', '\u{1F1EB}']) {
    const { review, excerpt } = excerptFor(
      'x'.repeat(LIMIT - 1) + char + ' tail'
    );
    assert.equal(excerpt.length, LIMIT - 1, char);
    assertReviewWellFormed(review);
  }
});

test('excerpts that are not cut inside a pair are unchanged', () => {
  // Shorter than the limit, and exactly the limit.
  assert.equal(excerptFor('Short clause.').excerpt, 'Short clause.');
  assert.equal(excerptFor('y'.repeat(LIMIT)).excerpt, 'y'.repeat(LIMIT));
  // Longer, cut between two ASCII characters.
  assert.equal(excerptFor('z'.repeat(LIMIT + 40)).excerpt, 'z'.repeat(LIMIT));
  // A complete pair that ends exactly at the limit is kept.
  const pairAtLimit = 'a'.repeat(LIMIT - 2) + '\u{1F600}' + ' tail';
  assert.equal(
    excerptFor(pairAtLimit).excerpt,
    'a'.repeat(LIMIT - 2) + '\u{1F600}'
  );
  assertReviewWellFormed(excerptFor(pairAtLimit).review);
  // A complete pair before the limit, cut after it.
  const pairBefore = '\u{1F600}' + 'b'.repeat(LIMIT + 10);
  assert.equal(
    excerptFor(pairBefore).excerpt,
    '\u{1F600}' + 'b'.repeat(LIMIT - 2)
  );
  assertReviewWellFormed(excerptFor(pairBefore).review);
  // Whitespace is collapsed and trimmed before the cut.
  assert.equal(excerptFor('  one\n\ttwo   three  ').excerpt, 'one two three');
});
