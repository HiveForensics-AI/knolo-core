import assert from 'node:assert/strict';
import test from 'node:test';
import {
  renderCegReview,
  reviewCegSource,
} from '../dist/experimental/kar/authoring/review.js';

test('reviewCegSource and renderCegReview reject reparented exotic built-ins', () => {
  const source = {
    format: 'ceg-source-1',
    concepts: { a: { label: 'A' } },
    evidence: { e1: { source: 'doc.txt' } },
    relations: [],
    bindings: [{ concept: 'a', evidence: 'e1', requirements: ['r1'] }],
  };
  const review = reviewCegSource(source);
  assert.equal(
    review.diagnostics.filter((d) => d.severity === 'error').length,
    0
  );

  const reparentedSource = Object.assign(new Date(), source);
  Object.setPrototypeOf(reparentedSource, Object.prototype);
  const badReview = reviewCegSource(reparentedSource);
  assert.ok(badReview.diagnostics.some((d) => d.code === 'CEG_SOURCE_INVALID'));

  const reparentedReview = Object.assign(new Map(), review);
  Object.setPrototypeOf(reparentedReview, Object.prototype);
  assert.equal(
    renderCegReview(reparentedReview),
    'CEG SOURCE REVIEW\ninvalid review'
  );
});
